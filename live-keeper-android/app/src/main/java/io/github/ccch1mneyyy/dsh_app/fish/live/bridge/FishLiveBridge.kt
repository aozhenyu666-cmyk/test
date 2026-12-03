package io.github.ccch1mneyyy.dsh_app.fish.live.bridge

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import io.github.ccch1mneyyy.dsh_app.fish.live.a11y.GeminiLauncher
import io.github.ccch1mneyyy.dsh_app.fish.live.core.EngineHealInput
import io.github.ccch1mneyyy.dsh_app.fish.live.core.EngineHealPolicy
import io.github.ccch1mneyyy.dsh_app.fish.live.core.FishLiveProtocol
import io.github.ccch1mneyyy.dsh_app.fish.live.core.KeeperState
import io.github.ccch1mneyyy.dsh_app.fish.live.data.FishLiveStore
import io.github.ccch1mneyyy.dsh_app.fish.live.service.KeepAliveWatchdog
import io.github.ccch1mneyyy.dsh_app.fish.live.service.LiveKeeperService

/**
 * 接收系统开机 / 解锁 / 大肥鱼跨端喂料广播（大肥鱼崩了也不影响独立运行）。
 */
class FishLiveReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        val app = context.applicationContext ?: context
        FishLiveStore.init(app)
        when (action) {
            Intent.ACTION_BOOT_COMPLETED,
            Intent.ACTION_LOCKED_BOOT_COMPLETED,
            "android.intent.action.QUICKBOOT_POWERON",
            "com.htc.intent.action.QUICKBOOT_POWERON",
            Intent.ACTION_MY_PACKAGE_REPLACED,
            Intent.ACTION_USER_PRESENT,
            Intent.ACTION_POWER_CONNECTED,
            Intent.ACTION_TIME_CHANGED,
            KeepAliveWatchdog.ACTION_KEEPALIVE_WATCHDOG,
            -> {
                if (FishLiveStore.config(app).keeperEnabled) {
                    LiveKeeperService.ensureRunning(app)
                    KeepAliveWatchdog.schedule(app)
                }
                if (action == Intent.ACTION_USER_PRESENT) {
                    val now = System.currentTimeMillis()
                    val st = DafeiyuEngineHealer.probeStatus(app)
                    FishLiveStore.latestDafeiyuStatus = st
                    val recent = synchronized(FishLiveStore.recentEngineHealWalls) { FishLiveStore.recentEngineHealWalls.toList() }
                    val dec = EngineHealPolicy.decide(
                        EngineHealInput(
                            nowWall = now,
                            minuteOfDay = FishLiveStore.minuteOfDay(now),
                            config = FishLiveStore.config(app),
                            keeperState = FishLiveStore.currentState,
                            screenOn = true,
                            engineStatus = st,
                            recentHealWalls = recent,
                        ),
                    )
                    if (dec.shouldHeal) {
                        DafeiyuEngineHealer.healNow(app, manual = false)
                    }
                }
            }
            FishLiveProtocol.ACTION_FEED_TARGET -> {
                val topic = intent.getStringExtra(FishLiveProtocol.EXTRA_TOPIC).orEmpty().trim()
                val brief = intent.getStringExtra(FishLiveProtocol.EXTRA_BRIEF).orEmpty().trim()
                val directLive = intent.getBooleanExtra(FishLiveProtocol.EXTRA_DIRECT_LIVE, false)
                val autoLaunch = intent.getBooleanExtra(FishLiveProtocol.EXTRA_AUTO_LAUNCH, false)
                val payload = listOf(topic, brief).filter { it.isNotEmpty() }.joinToString("：")
                if (payload.isNotEmpty()) {
                    FishLiveStore.addFragments(app, payload, source = "dafeiyu", pinFirst = true)
                }
                LiveKeeperService.ensureRunning(app)
                if (autoLaunch) {
                    GeminiLauncher.launch(app, directLive = directLive)
                }
            }
            FishLiveProtocol.ACTION_SYNC_SCHEDULE_MODE -> {
                val mode = intent.getStringExtra(FishLiveProtocol.EXTRA_MODE)
                    ?.trim()
                    ?.takeIf { it.isNotEmpty() }
                    ?: FishLiveProtocol.MODE_LIVE_ACTIVE
                val untilWall = intent.getLongExtra(FishLiveProtocol.EXTRA_UNTIL_WALL, 0L)
                val reason = intent.getStringExtra(FishLiveProtocol.EXTRA_REASON).orEmpty().trim()
                val cueTitle = intent.getStringExtra(FishLiveProtocol.EXTRA_CUE_TITLE).orEmpty().trim()
                val cueBody = intent.getStringExtra(FishLiveProtocol.EXTRA_CUE_BODY).orEmpty().trim()
                val energy = intent.getStringExtra(FishLiveProtocol.EXTRA_ENERGY_LEVEL).orEmpty().trim()
                FishLiveStore.dafeiyuScheduleMode = mode
                FishLiveStore.dafeiyuScheduleUntilMs = untilWall
                FishLiveStore.dafeiyuScheduleReason = reason
                if (cueTitle.isNotEmpty() || cueBody.isNotEmpty()) {
                    FishLiveStore.dafeiyuCueTitle = cueTitle
                    FishLiveStore.dafeiyuCueBody = cueBody
                }
                if (energy.isNotEmpty()) {
                    FishLiveStore.dafeiyuEnergyLevel = energy
                }
                io.github.ccch1mneyyy.dsh_app.fish.live.overlay.CueCapsuleOverlay.refreshIfShowing(app)
                FishLiveStore.notifyChanged()
                LiveKeeperService.ensureRunning(app)
            }
        }
    }
}

object FishLiveStatsSender {
    @Volatile private var lastBroadcastAtMs: Long = 0L

    fun broadcastNow(context: Context, closingNote: String = "", force: Boolean = false) {
        val now = System.currentTimeMillis()
        if (!force && now - lastBroadcastAtMs < 15_000L) return
        lastBroadcastAtMs = now
        val app = context.applicationContext ?: context
        val day = FishLiveStore.todayKey(now)
        val summary = FishLiveStore.ledger(app).summaryFor(day)
        val online = FishLiveStore.currentState == KeeperState.LIVE_ONLINE
        for (targetPkg in listOf(FishLiveProtocol.PKG_DSH_FISH, FishLiveProtocol.PKG_DSH_BASE)) {
            runCatching {
                val i = Intent(FishLiveProtocol.ACTION_LIVE_STATS_BROADCAST).apply {
                    setPackage(targetPkg)
                    putExtra(FishLiveProtocol.EXTRA_TODAY_EFFECTIVE_SEC, summary.totalEffectiveSec)
                    putExtra(FishLiveProtocol.EXTRA_LONGEST_STREAK_SEC, summary.longestStreakSec)
                    putExtra(FishLiveProtocol.EXTRA_LIVE_ONLINE, online)
                    putExtra(FishLiveProtocol.EXTRA_CLOSING_NOTE, closingNote)
                    putExtra(FishLiveProtocol.EXTRA_UPDATED_AT_WALL, now)
                }
                app.sendBroadcast(i)
            }
        }
    }
}
