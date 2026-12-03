package io.github.ccch1mneyyy.dsh_app.fish.live.a11y

import android.accessibilityservice.AccessibilityService
import android.content.Context
import android.graphics.Rect
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import android.widget.Toast
import io.github.ccch1mneyyy.dsh_app.fish.live.core.AutoAction
import io.github.ccch1mneyyy.dsh_app.fish.live.core.AutoState
import io.github.ccch1mneyyy.dsh_app.fish.live.core.AutoStepInput
import io.github.ccch1mneyyy.dsh_app.fish.live.core.AutomatorPolicy
import io.github.ccch1mneyyy.dsh_app.fish.live.core.BlackboxRun
import io.github.ccch1mneyyy.dsh_app.fish.live.core.BlackboxTraceEntry
import io.github.ccch1mneyyy.dsh_app.fish.live.core.GeminiNodeMatcher
import io.github.ccch1mneyyy.dsh_app.fish.live.core.UiNodeSnapshot
import io.github.ccch1mneyyy.dsh_app.fish.live.data.FishLiveStore
import io.github.ccch1mneyyy.dsh_app.fish.live.service.LiveSignalEngine
import io.github.ccch1mneyyy.dsh_app.fish.live.service.ProxyGate

object GeminiLiveAutomator {
    private const val POLL_MS = 500L
    private const val MAX_NODES = 320
    private const val MAX_DEPTH = 30
    private val SAFE_TRANSITION_PKGS = setOf(
        "android",
        "com.android.systemui",
        "com.android.permissioncontroller",
        "com.google.android.permissioncontroller",
        "com.vivo.permissionmanager",
        "com.vivo.launcher",
        "com.iqoo.launcher",
        "com.android.launcher",
        "com.android.launcher3",
        "com.bbk.launcher2",
        "com.miui.home",
        "com.oppo.launcher",
        "com.sec.android.app.launcher",
        "com.google.android.apps.nexuslauncher",
    ) + ProxyGate.PROXY_PACKAGES

    private val SYSTEM_DIALOG_PKGS = setOf(
        "com.android.systemui",
        "android",
        "com.vivo.permissionmanager",
        "com.android.permissioncontroller",
        "com.google.android.permissioncontroller",
    )

    private val main = Handler(Looper.getMainLooper())
    @Volatile private var activeToken = 0
    @Volatile private var running = false
    private var activeRunnable: Runnable? = null

    fun isRunning(): Boolean = running

    fun cancel() {
        activeToken++
        running = false
        activeRunnable?.let { main.removeCallbacks(it) }
        activeRunnable = null
    }

    fun run(
        app: Context,
        brief: String,
        directLive: Boolean,
        requestScreenShare: Boolean,
        requestCamera: Boolean,
        onResult: ((ok: Boolean, reason: String) -> Unit)? = null,
    ) {
        val appCtx = app.applicationContext ?: app
        val task = Runnable {
            startOnMain(appCtx, brief, directLive, requestScreenShare, requestCamera, onResult)
        }
        if (Looper.myLooper() == Looper.getMainLooper()) task.run() else main.post(task)
    }

    private fun startOnMain(
        app: Context,
        brief: String,
        directLive: Boolean,
        requestScreenShare: Boolean,
        requestCamera: Boolean,
        onResult: ((Boolean, String) -> Unit)?,
    ) {
        cancel()
        val token = activeToken
        running = true
        val startElapsed = SystemClock.elapsedRealtime()
        val startWall = System.currentTimeMillis()
        val traces = ArrayList<BlackboxTraceEntry>(16)
        fun trace(step: String, detail: String) {
            traces.add(BlackboxTraceEntry(SystemClock.elapsedRealtime() - startElapsed, step, detail))
        }
        trace("START", "directLive=$directLive share=$requestScreenShare cam=$requestCamera briefLen=${brief.length}")

        var state = AutoState.WAIT_GEMINI
        var round = 0
        var sawGemini = false
        var briefWritten = false
        var sendClicked = false
        var replyWait = 0
        var liveClicked = false
        var liveMiss = 0
        var liveAttempts = 0
        var liveVerify = 0
        var followWait = 0

        fun finish(ok: Boolean, reason: String) {
            if (token != activeToken) return
            running = false
            activeRunnable = null
            val dur = (SystemClock.elapsedRealtime() - startElapsed).coerceAtLeast(0L)
            trace(if (ok) "DONE" else "ABORT", reason)
            FishLiveStore.recordBlackboxRun(
                app,
                BlackboxRun(
                    id = "run_$startWall",
                    startedAtWall = startWall,
                    launchMode = if (directLive) "direct_live" else "inject_and_live",
                    ok = ok,
                    finalReason = reason,
                    durationMs = dur,
                    traces = traces.toList(),
                ),
            )
            if (!ok) {
                GeminiLauncher.copyToClipboard(app, brief)
                val msg = if (reason.startsWith("foreground_switched")) {
                    "已切离 Gemini，停止自动点选（简报在剪贴板）"
                } else {
                    "未能自动完成切 Live（$reason），简报已在剪贴板"
                }
                runCatching { Toast.makeText(app, msg, Toast.LENGTH_LONG).show() }
            }
            onResult?.invoke(ok, reason)
        }

        val step = object : Runnable {
            override fun run() {
                if (token != activeToken) return
                val service = LiveA11yService.instance
                if (service == null) {
                    finish(false, "a11y_disconnected")
                    return
                }
                val cfg = FishLiveStore.config(app)
                val includeSystemDialogs = state == AutoState.CLICK_SHARE || state == AutoState.CLICK_SHARE_CONFIRM
                val captured = captureNodes(service, includeSystemDialogs)
                try {
                    val elapsed = SystemClock.elapsedRealtime() - startElapsed
                    val sigOnline = runCatching {
                        LiveSignalEngine.probe(app, cfg.mutedPauseSec).voiceLiveActive
                    }.getOrDefault(false)

                    val out = AutomatorPolicy.decide(
                        AutoStepInput(
                            state = state,
                            round = round,
                            elapsedMs = elapsed,
                            frontPackage = captured.frontPkg,
                            ownPackage = app.packageName,
                            brief = brief,
                            directLive = directLive,
                            requestScreenShare = requestScreenShare,
                            requestCamera = requestCamera,
                            liveSignalOnline = sigOnline,
                            config = cfg,
                            nodes = captured.snapshots,
                            sawGeminiWindow = sawGemini,
                            briefWritten = briefWritten,
                            sendClicked = sendClicked,
                            replyWaitRounds = replyWait,
                            liveClicked = liveClicked,
                            liveMissRounds = liveMiss,
                            liveClickAttempts = liveAttempts,
                            liveVerifyRounds = liveVerify,
                            followUpWaitRounds = followWait,
                            safeSystemPackages = SAFE_TRANSITION_PKGS,
                        ),
                    )
                    round++
                    var nextState = out.nextState
                    var nextWritten = out.briefWritten
                    var nextSent = out.sendClicked
                    var nextLiveClicked = out.liveClicked

                    when (val act = out.action) {
                        is AutoAction.Wait -> Unit
                        is AutoAction.PasteBrief -> {
                            val node = captured.nativeMap[act.node.id]
                            val ok = node != null && writeBrief(app, node, act.node, act.text)
                            trace("PASTE", "ok=$ok")
                            if (!ok) {
                                nextState = AutoState.PASTE_BRIEF
                                nextWritten = false
                            }
                        }
                        is AutoAction.ClickNode -> {
                            val node = captured.nativeMap[act.node.id]
                            val ok = node != null && clickNodeOrParent(node)
                            trace("CLICK_${act.kind}", "ok=$ok")
                            if (!ok) {
                                when {
                                    act.kind == "send" -> {
                                        nextState = AutoState.CLICK_SEND
                                        nextSent = false
                                    }
                                    act.kind.startsWith("live") -> {
                                        nextState = AutoState.CLICK_LIVE
                                        nextLiveClicked = false
                                    }
                                }
                            } else if (out.nextState == AutoState.DONE) {
                                finish(true, "clicked_${act.kind}")
                                return
                            }
                        }
                        is AutoAction.TapCoordinate -> {
                            val dispatched = service.performTap(act.xRatio, act.yRatio)
                            trace("TAP_${act.kind}", "x=${"%.2f".format(act.xRatio)},y=${"%.2f".format(act.yRatio)} ok=$dispatched")
                            if (out.nextState == AutoState.DONE) {
                                finish(dispatched, if (dispatched) "tapped_${act.kind}" else "gesture_failed")
                                return
                            }
                        }
                        is AutoAction.Finish -> {
                            finish(true, act.reason)
                            return
                        }
                        is AutoAction.Abort -> {
                            finish(false, act.reason)
                            return
                        }
                    }

                    state = nextState
                    sawGemini = out.sawGeminiWindow
                    briefWritten = nextWritten
                    sendClicked = nextSent
                    replyWait = out.replyWaitRounds
                    liveClicked = nextLiveClicked
                    liveMiss = out.liveMissRounds
                    liveAttempts = out.liveClickAttempts
                    liveVerify = out.liveVerifyRounds
                    followWait = out.followUpWaitRounds

                    val delay = when (out.action) {
                        is AutoAction.PasteBrief -> 380L
                        is AutoAction.ClickNode -> 650L
                        is AutoAction.TapCoordinate -> 850L
                        else -> POLL_MS
                    }
                    main.postDelayed(this, delay)
                } finally {
                    captured.recycle()
                }
            }
        }
        activeRunnable = step
        main.postDelayed(step, 420L)
    }

    private data class Captured(
        val frontPkg: String?,
        val snapshots: List<UiNodeSnapshot>,
        val nativeMap: Map<Int, AccessibilityNodeInfo>,
        val allNatives: List<AccessibilityNodeInfo>,
    ) {
        @Suppress("DEPRECATION")
        fun recycle() {
            if (Build.VERSION.SDK_INT < 33) {
                allNatives.forEach { runCatching { it.recycle() } }
            }
        }
    }

    private fun captureNodes(service: AccessibilityService, includeSystemDialogs: Boolean = false): Captured {
        val natives = ArrayList<AccessibilityNodeInfo>(64)
        val snaps = ArrayList<UiNodeSnapshot>(64)
        val map = HashMap<Int, AccessibilityNodeInfo>(64)
        var frontPkg: String? = null
        var targetRoot: AccessibilityNodeInfo? = null

        val windows = runCatching { service.windows }.getOrNull().orEmpty()
        try {
            val rect = Rect()
            for (w in windows.sortedByDescending { it.layer }) {
                val allowedType = w.type == AccessibilityWindowInfo.TYPE_APPLICATION ||
                    (includeSystemDialogs && w.type == AccessibilityWindowInfo.TYPE_SYSTEM && (w.isActive || w.isFocused))
                if (!allowedType) continue
                w.getBoundsInScreen(rect)
                if (rect.isEmpty) continue
                val root = w.root ?: if (w.isActive || w.isFocused) runCatching { service.rootInActiveWindow }.getOrNull() else null
                if (root == null) continue
                val pkg = root.packageName?.toString()
                if (frontPkg == null && !pkg.isNullOrBlank()) frontPkg = pkg
                val wantWindow = GeminiNodeMatcher.isGeminiPackage(pkg) ||
                    (includeSystemDialogs && pkg in SYSTEM_DIALOG_PKGS)
                if (wantWindow) {
                    targetRoot = root
                    break
                } else {
                    release(root)
                    if (frontPkg != null) break
                }
            }
        } finally {
            @Suppress("DEPRECATION")
            if (Build.VERSION.SDK_INT < 33) {
                windows.forEach { runCatching { it.recycle() } }
            }
        }

        if (targetRoot == null) {
            val active = runCatching { service.rootInActiveWindow }.getOrNull()
            if (active != null) {
                val pkg = active.packageName?.toString()
                if (frontPkg == null && !pkg.isNullOrBlank()) frontPkg = pkg
                val wantWindow = GeminiNodeMatcher.isGeminiPackage(pkg) ||
                    (includeSystemDialogs && pkg in SYSTEM_DIALOG_PKGS)
                if (wantWindow) targetRoot = active else release(active)
            }
        }

        val root = targetRoot ?: return Captured(frontPkg, emptyList(), emptyMap(), emptyList())
        traverse(root, 0, snaps, map, natives)
        return Captured(frontPkg, snaps, map, natives)
    }

    private fun traverse(
        node: AccessibilityNodeInfo,
        depth: Int,
        snaps: MutableList<UiNodeSnapshot>,
        map: MutableMap<Int, AccessibilityNodeInfo>,
        all: MutableList<AccessibilityNodeInfo>,
    ) {
        if (depth > MAX_DEPTH || snaps.size >= MAX_NODES) {
            release(node)
            return
        }
        val id = all.size
        all.add(node)
        if (!node.isVisibleToUser) return
        val actions = node.actionList
        val visibleText = if (Build.VERSION.SDK_INT >= 26 && node.isShowingHintText) "" else node.text?.toString().orEmpty()
        snaps.add(
            UiNodeSnapshot(
                id = id,
                packageName = node.packageName?.toString().orEmpty(),
                className = node.className?.toString().orEmpty(),
                text = visibleText,
                contentDescription = node.contentDescription?.toString().orEmpty(),
                hintText = if (Build.VERSION.SDK_INT >= 26) node.hintText?.toString().orEmpty() else "",
                viewIdResourceName = node.viewIdResourceName.orEmpty(),
                isEditable = node.isEditable,
                isClickable = node.isClickable,
                isEnabled = node.isEnabled,
                isVisibleToUser = node.isVisibleToUser,
                isFocused = node.isFocused,
                isPassword = node.isPassword,
                supportsSetText = actions.any { it.id == AccessibilityNodeInfo.ACTION_SET_TEXT },
                supportsPaste = actions.any { it.id == AccessibilityNodeInfo.ACTION_PASTE },
            ),
        )
        map[id] = node
        val count = node.childCount
        for (i in 0 until count) {
            if (snaps.size >= MAX_NODES) break
            val child = runCatching { node.getChild(i) }.getOrNull() ?: continue
            traverse(child, depth + 1, snaps, map, all)
        }
    }

    private fun writeBrief(app: Context, node: AccessibilityNodeInfo, snap: UiNodeSnapshot, text: String): Boolean {
        GeminiLauncher.copyToClipboard(app, text)
        if (!node.isFocused) {
            runCatching { node.performAction(AccessibilityNodeInfo.ACTION_FOCUS) }
            runCatching { node.performAction(AccessibilityNodeInfo.ACTION_CLICK) }
        }
        if (snap.supportsSetText) {
            val args = Bundle().apply {
                putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text)
            }
            if (runCatching { node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args) }.getOrDefault(false)) {
                return true
            }
        }
        return runCatching { node.performAction(AccessibilityNodeInfo.ACTION_PASTE) }.getOrDefault(false)
    }

    private fun clickNodeOrParent(node: AccessibilityNodeInfo): Boolean {
        if (node.isEnabled && node.isClickable && runCatching { node.performAction(AccessibilityNodeInfo.ACTION_CLICK) }.getOrDefault(false)) {
            return true
        }
        var p = runCatching { node.parent }.getOrNull()
        var depth = 0
        while (p != null && depth < 4) {
            val next = if (depth + 1 < 4) runCatching { p.parent }.getOrNull() else null
            val ok = p.isEnabled && p.isClickable && runCatching { p.performAction(AccessibilityNodeInfo.ACTION_CLICK) }.getOrDefault(false)
            release(p)
            if (ok) {
                next?.let(::release)
                return true
            }
            p = next
            depth++
        }
        p?.let(::release)
        return false
    }

    @Suppress("DEPRECATION")
    private fun release(node: AccessibilityNodeInfo) {
        if (Build.VERSION.SDK_INT < 33) runCatching { node.recycle() }
    }
}
