package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.proactive

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build

/**
 * 轻量跨端桥接：当独立纯原生 App `FishLive`（io.github.ccch1mneyyy.dsh_app.fish.live）已安装时，
 * 大肥鱼自动让出 Gemini Live 后台重探针与断线锁页控制权，只做单向目标投喂与接收统计回传。
 * 完全不碰 MCP 文本桥，大肥鱼引擎停了或未装新 App 时自动退回原行为。
 */
object FishLiveRelay {
    const val FISH_LIVE_PKG = "io.github.ccch1mneyyy.dsh_app.fish.live"
    const val ACTION_FEED_TARGET = "io.github.ccch1mneyyy.dsh_app.fish.live.ACTION_FEED_TARGET"
    const val ACTION_KEEPALIVE_WATCHDOG = "io.github.ccch1mneyyy.dsh_app.fish.live.ACTION_KEEPALIVE_WATCHDOG"
    const val ACTION_LIVE_STATS_BROADCAST = "io.github.ccch1mneyyy.dsh_app.fish.live.ACTION_LIVE_STATS_BROADCAST"
    const val ACTION_SYNC_SCHEDULE_MODE = "io.github.ccch1mneyyy.dsh_app.fish.live.ACTION_SYNC_SCHEDULE_MODE"

    data class RemoteLiveStats(
        val todayEffectiveSec: Int = 0,
        val longestStreakSec: Int = 0,
        val liveOnline: Boolean = false,
        val closingNote: String = "",
        val updatedAtWall: Long = 0L,
    )

    @Volatile var latestStats: RemoteLiveStats = RemoteLiveStats()
        internal set
    @Volatile private var lastKeepAlivePingMs: Long = 0L
    @Volatile private var lastScheduleSig: String = ""
    @Volatile private var lastScheduleSyncAtMs: Long = 0L

    fun isStandaloneInstalled(context: Context?): Boolean {
        val ctx = context ?: return false
        return runCatching {
            val pm = ctx.packageManager ?: return@runCatching false
            if (Build.VERSION.SDK_INT >= 33) {
                pm.getPackageInfo(FISH_LIVE_PKG, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(FISH_LIVE_PKG, 0)
            }
            true
        }.getOrDefault(false)
    }

    fun forwardBrief(
        context: Context,
        topic: String,
        brief: String,
        directLive: Boolean,
        autoLaunch: Boolean = true,
    ): Boolean {
        if (!isStandaloneInstalled(context)) return false
        return runCatching {
            val intent = Intent(ACTION_FEED_TARGET).apply {
                setPackage(FISH_LIVE_PKG)
                putExtra("topic", topic)
                putExtra("brief", brief)
                putExtra("directLive", directLive)
                putExtra("autoLaunch", autoLaunch)
                putExtra("source", "dafeiyu")
            }
            context.applicationContext.sendBroadcast(intent)
            true
        }.getOrDefault(false)
    }

    /**
     * 双向互保：大肥鱼在后台巡检存活时每 3 分钟轻拍一次语锚Live，确保其前台保活与看门狗不掉线。
     */
    fun pingKeepAlive(context: Context?, minIntervalMs: Long = 180_000L): Boolean {
        val ctx = context ?: return false
        if (!isStandaloneInstalled(ctx)) return false
        val now = System.currentTimeMillis()
        if (now - lastKeepAlivePingMs < minIntervalMs) return false
        lastKeepAlivePingMs = now
        return runCatching {
            val intent = Intent(ACTION_KEEPALIVE_WATCHDOG).apply {
                setPackage(FISH_LIVE_PKG)
            }
            ctx.applicationContext.sendBroadcast(intent)
            true
        }.getOrDefault(false)
    }

    /**
     * 向语锚 Live 同步大肥鱼 4 态调度指令及视觉靶子（带 30 秒同签名去重）。
     */
    fun syncScheduleMode(
        context: Context?,
        mode: String,
        untilWall: Long = 0L,
        reason: String = "",
        cueTitle: String = "",
        cueBody: String = "",
        energyLevel: String = "",
        force: Boolean = false,
    ): Boolean {
        val ctx = context ?: return false
        if (!isStandaloneInstalled(ctx)) return false
        val cleanMode = mode.trim().ifBlank { "LIVE_CO_PILOT" }
        val cleanReason = reason.trim()
        val cleanTitle = cueTitle.trim().take(80)
        val cleanBody = cueBody.trim().take(180)
        val cleanEnergy = energyLevel.trim()
        val sig = "$cleanMode|$untilWall|$cleanReason|$cleanTitle|$cleanBody|$cleanEnergy"
        val now = System.currentTimeMillis()
        if (!force && sig == lastScheduleSig && now - lastScheduleSyncAtMs < 30_000L) {
            return false
        }
        lastScheduleSig = sig
        lastScheduleSyncAtMs = now
        return runCatching {
            val intent = Intent(ACTION_SYNC_SCHEDULE_MODE).apply {
                setPackage(FISH_LIVE_PKG)
                putExtra("mode", cleanMode)
                putExtra("untilWall", untilWall)
                putExtra("reason", cleanReason)
                putExtra("cueTitle", cleanTitle)
                putExtra("cueBody", cleanBody)
                putExtra("energyLevel", cleanEnergy)
            }
            ctx.applicationContext.sendBroadcast(intent)
            true
        }.getOrDefault(false)
    }
}

class FishLiveStatsReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        if (intent?.action != FishLiveRelay.ACTION_LIVE_STATS_BROADCAST) return
        val prev = FishLiveRelay.latestStats
        val nowOnline = intent.getBooleanExtra("liveOnline", false)
        val todaySec = intent.getIntExtra("todayEffectiveSec", 0).coerceAtLeast(0)
        val longestSec = intent.getIntExtra("longestStreakSec", 0).coerceAtLeast(0)
        val note = intent.getStringExtra("closingNote").orEmpty().take(300)
        val next = FishLiveRelay.RemoteLiveStats(
            todayEffectiveSec = todaySec,
            longestStreakSec = longestSec,
            liveOnline = nowOnline,
            closingNote = note,
            updatedAtWall = intent.getLongExtra("updatedAtWall", System.currentTimeMillis()),
        )
        FishLiveRelay.latestStats = next
        val deltaSec = (todaySec - prev.todayEffectiveSec).coerceAtLeast(0)
        if ((prev.liveOnline && !nowOnline) || note.isNotBlank()) {
            val sessionSec = if (deltaSec > 0) deltaSec else longestSec
            runCatching {
                ProactiveRuntime.ensure(context)
                ProactiveRuntime.onFishLiveEnded(sessionSec.toLong(), note)
            }
        }
    }
}
