package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.proactive

import android.accessibilityservice.AccessibilityService
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.Toast
import io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core.BeijingClock
import io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core.ShortVideoGuardPolicy
import java.time.Instant

/**
 * Mindful-style in-app short-content blocker.
 * Intercepts short-video sub-pages (WeChat Finder, Bilibili Story/Pegasus, Douyin/Kuaishou,
 * Xiaohongshu Video Feed) using [AccessibilityService.GLOBAL_ACTION_BACK] while preserving chat & study.
 */
object ShortVideoGuard {
    private const val TAG = "DshShortVideoGuard"
    private const val PREFS = "dsh_short_video_guard"
    private const val KEY_ENABLED = "enabled"
    private const val KEY_WECHAT_FINDER = "block_wechat_finder"
    private const val KEY_BILI_SHORTS = "block_bili_shorts"
    private const val KEY_DOUYIN_KS = "block_douyin_kuaishou"
    private const val KEY_XHS_VIDEO = "block_xhs_video"
    private const val KEY_BLOCKED_DAY = "blocked_day"
    private const val KEY_BLOCKED_COUNT = "blocked_count"
    private const val COOLDOWN_MS = 2_500L

    private val lock = Any()
    private val main = Handler(Looper.getMainLooper())
    @Volatile private var lastActionAt = 0L

    private fun prefs(ctx: Context) = ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun todayKey(): String = Instant.now().atZone(BeijingClock.ZONE).toLocalDate().toString()

    fun readConfig(ctx: Context): ShortVideoGuardPolicy.Config = synchronized(lock) {
        val p = prefs(ctx)
        ShortVideoGuardPolicy.Config(
            enabled = p.getBoolean(KEY_ENABLED, false),
            blockWechatFinder = p.getBoolean(KEY_WECHAT_FINDER, true),
            blockBiliShorts = p.getBoolean(KEY_BILI_SHORTS, true),
            blockDouyinKuaishou = p.getBoolean(KEY_DOUYIN_KS, true),
            blockXhsVideo = p.getBoolean(KEY_XHS_VIDEO, true),
            blockMoments = false,
        )
    }

    fun updateConfig(
        ctx: Context,
        enabled: Boolean? = null,
        blockWechatFinder: Boolean? = null,
        blockBiliShorts: Boolean? = null,
        blockDouyinKuaishou: Boolean? = null,
        blockXhsVideo: Boolean? = null,
    ): ShortVideoGuardPolicy.Config = synchronized(lock) {
        val cur = readConfig(ctx)
        val next = ShortVideoGuardPolicy.Config(
            enabled = enabled ?: cur.enabled,
            blockWechatFinder = blockWechatFinder ?: cur.blockWechatFinder,
            blockBiliShorts = blockBiliShorts ?: cur.blockBiliShorts,
            blockDouyinKuaishou = blockDouyinKuaishou ?: cur.blockDouyinKuaishou,
            blockXhsVideo = blockXhsVideo ?: cur.blockXhsVideo,
            blockMoments = false,
        )
        prefs(ctx).edit()
            .putBoolean(KEY_ENABLED, next.enabled)
            .putBoolean(KEY_WECHAT_FINDER, next.blockWechatFinder)
            .putBoolean(KEY_BILI_SHORTS, next.blockBiliShorts)
            .putBoolean(KEY_DOUYIN_KS, next.blockDouyinKuaishou)
            .putBoolean(KEY_XHS_VIDEO, next.blockXhsVideo)
            .apply()
        next
    }

    fun blockedTodayCount(ctx: Context): Int = synchronized(lock) {
        val p = prefs(ctx)
        val day = todayKey()
        if (p.getString(KEY_BLOCKED_DAY, "") == day) p.getInt(KEY_BLOCKED_COUNT, 0) else 0
    }

    private fun incrementBlockedToday(ctx: Context): Int = synchronized(lock) {
        val p = prefs(ctx)
        val day = todayKey()
        val cur = if (p.getString(KEY_BLOCKED_DAY, "") == day) p.getInt(KEY_BLOCKED_COUNT, 0) else 0
        val next = cur + 1
        p.edit().putString(KEY_BLOCKED_DAY, day).putInt(KEY_BLOCKED_COUNT, next).apply()
        next
    }

    fun statusMap(ctx: Context): Map<String, Any?> {
        val cfg = readConfig(ctx)
        return linkedMapOf(
            "enabled" to cfg.enabled,
            "blockWechatFinder" to cfg.blockWechatFinder,
            "blockBiliShorts" to cfg.blockBiliShorts,
            "blockDouyinKuaishou" to cfg.blockDouyinKuaishou,
            "blockXhsVideo" to cfg.blockXhsVideo,
            "blockedTodayCount" to blockedTodayCount(ctx),
        )
    }

    fun onWindow(service: AccessibilityService, pkg: String?, className: String?) {
        val cfg = readConfig(service)
        if (!cfg.enabled) return
        val now = SystemClock.elapsedRealtime()
        if (now - lastActionAt < COOLDOWN_MS) return

        val p = pkg?.trim().orEmpty()
        if (p.isEmpty()) return
        val hints = if (p == "tv.danmaku.bili" || p == "com.bilibili.app.in") {
            collectQuickHints(service.rootInActiveWindow)
        } else {
            emptyList()
        }
        val hit = ShortVideoGuardPolicy.classifyShortVideo(p, className, cfg, hints) ?: return
        if (LockSafety.disarmed(service)) return
        if (LockSafety.shadowHit(service, p, hit.reason, "short_video_${hit.platform}")) return

        lastActionAt = now
        val count = incrementBlockedToday(service)
        Log.i(TAG, "short-video blocked: ${hit.platform} ($p/$className) count=$count")
        runCatching { service.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK) }
        if (hit.goHomeAfterBack) {
            main.postDelayed({
                runCatching { service.performGlobalAction(AccessibilityService.GLOBAL_ACTION_HOME) }
            }, 150L)
        }
        main.post {
            runCatching {
                Toast.makeText(service.applicationContext, hit.reason, Toast.LENGTH_SHORT).show()
            }
        }
        runCatching {
            ProactiveRuntime.onWechatHit("short_${hit.platform}", 3_000L)
        }
    }

    private fun collectQuickHints(root: AccessibilityNodeInfo?): List<String> {
        if (root == null) return emptyList()
        val out = ArrayList<String>(16)
        fun walk(node: AccessibilityNodeInfo?, depth: Int) {
            if (node == null || depth > 5 || out.size >= 24) return
            node.text?.toString()?.takeIf { it.isNotBlank() }?.let { out.add(it) }
            node.contentDescription?.toString()?.takeIf { it.isNotBlank() }?.let { out.add(it) }
            for (i in 0 until minOf(node.childCount, 8)) {
                walk(runCatching { node.getChild(i) }.getOrNull(), depth + 1)
            }
        }
        walk(root, 0)
        return out
    }
}
