package io.github.ccch1mneyyy.dsh_app.fish.live.bridge

import android.accessibilityservice.AccessibilityService
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.Toast
import io.github.ccch1mneyyy.dsh_app.fish.live.a11y.LiveA11yService
import io.github.ccch1mneyyy.dsh_app.fish.live.core.BlackboxRun
import io.github.ccch1mneyyy.dsh_app.fish.live.core.BlackboxTraceEntry
import io.github.ccch1mneyyy.dsh_app.fish.live.core.DafeiyuEngineStatus
import io.github.ccch1mneyyy.dsh_app.fish.live.core.FishLiveProtocol
import io.github.ccch1mneyyy.dsh_app.fish.live.data.FishLiveStore

/**
 * 主动监测大肥鱼引擎健康状态；当大肥鱼引擎掉线/被杀时，由「语锚Live」自动打开大肥鱼并稳住 10 秒拉起引擎。
 */
object DafeiyuEngineHealer {
    private val main = Handler(Looper.getMainLooper())
    private val START_BUTTON_LABELS = listOf("启动引擎", "重启引擎", "立即启动", "重新启动", "启动")
    private val EXCLUDE_LABELS = listOf("停止", "关闭", "自启动", "开机")
    @Volatile private var healing = false

    fun findInstalledTargetPkg(context: Context): String? {
        val pm = context.packageManager ?: return null
        for (pkg in listOf(FishLiveProtocol.PKG_DSH_FISH, FishLiveProtocol.PKG_DSH_BASE)) {
            val ok = runCatching {
                if (Build.VERSION.SDK_INT >= 33) {
                    pm.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(0))
                } else {
                    @Suppress("DEPRECATION")
                    pm.getPackageInfo(pkg, 0)
                }
                true
            }.getOrDefault(false)
            if (ok) return pkg
        }
        return null
    }

    fun probeStatus(context: Context): DafeiyuEngineStatus {
        val app = context.applicationContext ?: context
        val pkg = findInstalledTargetPkg(app)
            ?: return DafeiyuEngineStatus(installed = false, checkedAtWall = System.currentTimeMillis())

        val authority = "$pkg.guardian_health"
        val uri = Uri.parse("content://$authority")
        val extras = Bundle().apply { putString("pkg", FishLiveProtocol.PKG_FISH_LIVE) }
        val res = runCatching {
            app.contentResolver.call(uri, "liveStatus", null, extras)
        }.getOrNull()

        if (res != null && res.getBoolean("ok", false)) {
            return DafeiyuEngineStatus(
                installed = true,
                targetPkg = pkg,
                reachable = true,
                enginePhase = res.getString("enginePhase").orEmpty().ifBlank { "unknown" },
                serviceRunning = res.getBoolean("dshServiceRunning", false),
                engineWanted = res.getBoolean("engineWanted", true),
                a11yConnected = res.getBoolean("a11yConnected", false),
                checkedAtWall = System.currentTimeMillis(),
            )
        }
        return DafeiyuEngineStatus(
            installed = true,
            targetPkg = pkg,
            reachable = false,
            enginePhase = "unreachable",
            serviceRunning = false,
            engineWanted = true,
            a11yConnected = false,
            checkedAtWall = System.currentTimeMillis(),
        )
    }

    fun healNow(context: Context, manual: Boolean = false): Boolean {
        val app = context.applicationContext ?: context
        if (healing) return false
        val pkg = findInstalledTargetPkg(app) ?: run {
            if (manual) main.post { Toast.makeText(app, "未安装大肥鱼", Toast.LENGTH_SHORT).show() }
            return false
        }
        healing = true
        val nowWall = System.currentTimeMillis()
        synchronized(FishLiveStore.recentEngineHealWalls) {
            FishLiveStore.recentEngineHealWalls.removeAll { nowWall - it > 60 * 60_000L }
            FishLiveStore.recentEngineHealWalls.add(nowWall)
        }

        val cfg = FishLiveStore.config(app)
        val holdSec = cfg.fishEngineHoldSec
        val traces = ArrayList<BlackboxTraceEntry>(8)
        traces.add(BlackboxTraceEntry(0L, "HEAL_START", "pkg=$pkg holdSec=$holdSec manual=$manual"))

        val wakeIntent = Intent().apply {
            component = ComponentName(pkg, "io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.guardian.EngineWakeActivity")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION)
            putExtra("pkg", FishLiveProtocol.PKG_FISH_LIVE)
            putExtra("holdSec", holdSec)
        }

        val a11y = LiveA11yService.instance
        val wokeDirect = (a11y?.launchIntent(wakeIntent) == true) ||
            runCatching { app.startActivity(wakeIntent); true }.getOrDefault(false)
        traces.add(BlackboxTraceEntry(100L, "WAKE_ACTIVITY", "launched=$wokeDirect"))

        if (wokeDirect) {
            // 4 秒后复查一次；若仍未进入 starting/running，再启动大肥鱼主界面并用无障碍兜底点「启动引擎」
            main.postDelayed({
                val st = probeStatus(app)
                FishLiveStore.latestDafeiyuStatus = st
                if (st.reachable && (st.enginePhase == "running" || st.enginePhase == "starting")) {
                    traces.add(BlackboxTraceEntry(4_000L, "HEAL_OK", "phase=${st.enginePhase}"))
                    finishHeal(app, nowWall, true, "wake_activity_${st.enginePhase}", traces)
                } else {
                    traces.add(BlackboxTraceEntry(4_000L, "FALLBACK_MAIN", "phase=${st.enginePhase}"))
                    runMainUiFallback(app, pkg, holdSec, nowWall, traces)
                }
            }, 4_000L)
            return true
        }

        runMainUiFallback(app, pkg, holdSec, nowWall, traces)
        return true
    }

    private fun runMainUiFallback(
        app: Context,
        pkg: String,
        holdSec: Int,
        startedAtWall: Long,
        traces: MutableList<BlackboxTraceEntry>,
    ) {
        val launch = app.packageManager.getLaunchIntentForPackage(pkg)?.apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        val opened = launch != null && ((LiveA11yService.instance?.launchIntent(launch) == true) ||
            runCatching { app.startActivity(launch); true }.getOrDefault(false))
        traces.add(BlackboxTraceEntry(System.currentTimeMillis() - startedAtWall, "OPEN_MAIN", "opened=$opened"))
        if (!opened) {
            finishHeal(app, startedAtWall, false, "open_dafeiyu_failed", traces)
            return
        }

        var clicks = 0
        var ticks = 0
        val maxTicks = holdSec.coerceIn(5, 20)
        val watcher = object : Runnable {
            override fun run() {
                ticks++
                val st = probeStatus(app)
                FishLiveStore.latestDafeiyuStatus = st
                if (st.reachable && st.enginePhase == "running") {
                    traces.add(BlackboxTraceEntry(System.currentTimeMillis() - startedAtWall, "RUNNING_BACK", "ticks=$ticks"))
                    LiveA11yService.instance?.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK)
                    finishHeal(app, startedAtWall, true, "fallback_main_running", traces)
                    return
                }
                if (clicks < 2 && ticks >= 2) {
                    val svc = LiveA11yService.instance
                    if (svc != null && tryClickStartButton(svc, pkg)) {
                        clicks++
                        traces.add(BlackboxTraceEntry(System.currentTimeMillis() - startedAtWall, "A11Y_CLICK_START", "click#$clicks"))
                    }
                }
                if (ticks >= maxTicks) {
                    val okNow = st.reachable && (st.enginePhase == "running" || st.enginePhase == "starting")
                    LiveA11yService.instance?.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK)
                    finishHeal(app, startedAtWall, okNow, "fallback_timeout_${st.enginePhase}", traces)
                    return
                }
                main.postDelayed(this, 1_000L)
            }
        }
        main.postDelayed(watcher, 1_200L)
    }

    private fun tryClickStartButton(service: AccessibilityService, targetPkg: String): Boolean {
        val root = runCatching { service.rootInActiveWindow }.getOrNull() ?: return false
        return try {
            if (root.packageName?.toString() != targetPkg) return false
            val target = findStartNode(root, 0) ?: return false
            val ok = clickNodeOrAncestor(target)
            @Suppress("DEPRECATION")
            if (Build.VERSION.SDK_INT < 33) runCatching { target.recycle() }
            ok
        } finally {
            @Suppress("DEPRECATION")
            if (Build.VERSION.SDK_INT < 33) runCatching { root.recycle() }
        }
    }

    private fun findStartNode(node: AccessibilityNodeInfo, depth: Int): AccessibilityNodeInfo? {
        if (depth > 24 || !node.isVisibleToUser) return null
        val t = node.text?.toString()?.trim().orEmpty()
        val d = node.contentDescription?.toString()?.trim().orEmpty()
        val combined = "$t $d"
        val isMatch = START_BUTTON_LABELS.any { combined.contains(it) } &&
            EXCLUDE_LABELS.none { combined.contains(it) }
        if (isMatch && node.isEnabled) return node
        for (i in 0 until node.childCount) {
            val child = runCatching { node.getChild(i) }.getOrNull() ?: continue
            val found = findStartNode(child, depth + 1)
            if (found != null) {
                if (found !== child && Build.VERSION.SDK_INT < 33) {
                    @Suppress("DEPRECATION")
                    runCatching { child.recycle() }
                }
                return found
            }
            @Suppress("DEPRECATION")
            if (Build.VERSION.SDK_INT < 33) runCatching { child.recycle() }
        }
        return null
    }

    private fun clickNodeOrAncestor(node: AccessibilityNodeInfo): Boolean {
        if (node.isClickable && runCatching { node.performAction(AccessibilityNodeInfo.ACTION_CLICK) }.getOrDefault(false)) {
            return true
        }
        var p = runCatching { node.parent }.getOrNull()
        var d = 0
        while (p != null && d < 4) {
            val next = if (d + 1 < 4) runCatching { p.parent }.getOrNull() else null
            val ok = p.isEnabled && p.isClickable && runCatching { p.performAction(AccessibilityNodeInfo.ACTION_CLICK) }.getOrDefault(false)
            @Suppress("DEPRECATION")
            if (Build.VERSION.SDK_INT < 33) runCatching { p.recycle() }
            if (ok) {
                @Suppress("DEPRECATION")
                if (next != null && Build.VERSION.SDK_INT < 33) runCatching { next.recycle() }
                return true
            }
            p = next
            d++
        }
        @Suppress("DEPRECATION")
        if (p != null && Build.VERSION.SDK_INT < 33) runCatching { p.recycle() }
        return false
    }

    private fun finishHeal(
        app: Context,
        startedAtWall: Long,
        ok: Boolean,
        reason: String,
        traces: List<BlackboxTraceEntry>,
    ) {
        healing = false
        FishLiveStore.recordBlackboxRun(
            app,
            BlackboxRun(
                id = "heal_$startedAtWall",
                startedAtWall = startedAtWall,
                launchMode = "dafeiyu_engine_heal",
                ok = ok,
                finalReason = reason,
                durationMs = (System.currentTimeMillis() - startedAtWall).coerceAtLeast(0L),
                traces = traces,
            ),
        )
        FishLiveStore.notifyChanged()
    }
}
