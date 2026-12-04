package io.github.ccch1mneyyy.dsh_app.fish.live.service

import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import io.github.ccch1mneyyy.dsh_app.fish.live.R
import io.github.ccch1mneyyy.dsh_app.fish.live.a11y.GeminiLauncher
import io.github.ccch1mneyyy.dsh_app.fish.live.a11y.GeminiLiveAutomator
import io.github.ccch1mneyyy.dsh_app.fish.live.a11y.LiveA11yService
import io.github.ccch1mneyyy.dsh_app.fish.live.bridge.DafeiyuEngineHealer
import io.github.ccch1mneyyy.dsh_app.fish.live.bridge.FishLiveStatsSender
import io.github.ccch1mneyyy.dsh_app.fish.live.core.EmergencyPassOutcome
import io.github.ccch1mneyyy.dsh_app.fish.live.core.EngineHealInput
import io.github.ccch1mneyyy.dsh_app.fish.live.core.EngineHealPolicy
import io.github.ccch1mneyyy.dsh_app.fish.live.core.KeeperAction
import io.github.ccch1mneyyy.dsh_app.fish.live.core.KeeperState
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveStateMachine
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveTickInput
import io.github.ccch1mneyyy.dsh_app.fish.live.core.SafeForegroundPolicy
import io.github.ccch1mneyyy.dsh_app.fish.live.core.ScheduleAndGatePolicy
import io.github.ccch1mneyyy.dsh_app.fish.live.core.SessionLedger
import io.github.ccch1mneyyy.dsh_app.fish.live.core.SilenceHeartbeatAction
import io.github.ccch1mneyyy.dsh_app.fish.live.core.SilenceKeepalivePolicy
import io.github.ccch1mneyyy.dsh_app.fish.live.data.FishLiveStore
import io.github.ccch1mneyyy.dsh_app.fish.live.overlay.CoordinateCalibratorOverlay
import io.github.ccch1mneyyy.dsh_app.fish.live.overlay.CueCapsuleOverlay
import io.github.ccch1mneyyy.dsh_app.fish.live.overlay.PostLiveHarvestOverlay
import io.github.ccch1mneyyy.dsh_app.fish.live.ui.DropLockActivity
import io.github.ccch1mneyyy.dsh_app.fish.live.ui.MainActivity
import io.github.ccch1mneyyy.dsh_app.fish.live.ui.QuickLaunchActivity
import java.util.Locale

class LiveKeeperService : Service() {

    private val main = Handler(Looper.getMainLooper())
    private var lastTickWallMs = 0L
    private var lastLedgerFlushElapsedMs = 0L
    private var lastNotifUpdateElapsedMs = 0L
    private var lastDropLockShownWallMs = 0L
    private var lastFishProbeElapsedMs = 0L
    private var screenReceiver: BroadcastReceiver? = null
    private var cpuWakeLock: PowerManager.WakeLock? = null

    private val ticker = object : Runnable {
        override fun run() {
            step()
            val delay = if (FishLiveStore.latestSignals.screenOn) 2_000L else 6_000L
            main.postDelayed(this, delay)
        }
    }

    override fun onCreate() {
        super.onCreate()
        isRunning = true
        FishLiveStore.init(this)
        ensureChannel()
        startForegroundCompat(buildNotification())
        LiveSignalEngine.ensureWatchers(this)
        LiveSignalEngine.setOnSignalChanged { main.post { step() } }
        registerScreenReceiver()
        KeepAliveWatchdog.schedule(this)
        lastTickWallMs = System.currentTimeMillis()
        main.post(ticker)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_PAUSE_10M -> {
                val now = System.currentTimeMillis()
                val res = ScheduleAndGatePolicy.requestEmergencyPass(FishLiveStore.todayKey(now), now, FishLiveStore.config(this))
                if (res is EmergencyPassOutcome.Granted) {
                    FishLiveStore.updateConfig(this) { res.updatedConfig }
                }
                step()
            }
        }
        return START_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        super.onTaskRemoved(rootIntent)
        val cfg = FishLiveStore.config(this)
        if (cfg.keeperEnabled && cfg.autoStartWatchdogEnabled) {
            KeepAliveWatchdog.scheduleImmediateRestart(this, delayMs = 1_200L)
        }
    }

    override fun onDestroy() {
        isRunning = false
        main.removeCallbacks(ticker)
        LiveSignalEngine.setOnSignalChanged(null)
        CueCapsuleOverlay.dismiss()
        PostLiveHarvestOverlay.dismiss()
        releaseCpuWakeLock()
        FishLiveStore.persistLedgerNow(this)
        runCatching { screenReceiver?.let(::unregisterReceiver) }
        screenReceiver = null
        val cfg = FishLiveStore.config(this)
        if (cfg.keeperEnabled && cfg.autoStartWatchdogEnabled) {
            KeepAliveWatchdog.scheduleImmediateRestart(this, delayMs = 1_800L)
        }
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun registerScreenReceiver() {
        val r = object : BroadcastReceiver() {
            override fun onReceive(context: Context?, intent: Intent?) {
                main.post { step() }
            }
        }
        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_ON)
            addAction(Intent.ACTION_SCREEN_OFF)
        }
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(r, filter, RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("UnspecifiedRegisterReceiverFlag")
            registerReceiver(r, filter)
        }
        screenReceiver = r
    }

    private fun step() {
        val nowWall = System.currentTimeMillis()
        val nowElapsed = SystemClock.elapsedRealtime()
        val dtSec = if (lastTickWallMs <= 0L) 0 else ((nowWall - lastTickWallMs) / 1000L).toInt().coerceIn(0, 15)
        lastTickWallMs = nowWall

        val cfg = FishLiveStore.config(this)
        val signals = LiveSignalEngine.probe(this, cfg.mutedPauseSec)
        FishLiveStore.latestSignals = signals

        val day = FishLiveStore.todayKey(nowWall)
        val ledgerBefore = FishLiveStore.ledger(this)
        val remainingText = ledgerBefore.summaryFor(day).remainingTextSec
        val safeFront = SafeForegroundPolicy.isSafeForeground(
            frontPackage = signals.frontPackage,
            ownPackage = packageName,
            ownUiResumed = FishLiveStore.ownUiResumed,
            calibratorShowing = CoordinateCalibratorOverlay.isShowing(),
            extraWhitelist = cfg.safeWhitelistPackages,
        )
        val liveSatisfied = signals.satisfiedFor(cfg.checkMode)
        if (signals.inGeminiPkg && !liveSatisfied && !signals.voiceLiveActive && signals.screenOn) {
            if (FishLiveStore.geminiTextEnteredWallMs <= 0L) {
                FishLiveStore.geminiTextEnteredWallMs = nowWall
            }
        } else {
            FishLiveStore.geminiTextEnteredWallMs = 0L
        }
        val escapingNonSafe = signals.screenOn &&
            !liveSatisfied &&
            !signals.inGeminiPkg &&
            !safeFront &&
            !FishLiveStore.isInConnectingWindow()
        if (escapingNonSafe) {
            if (FishLiveStore.nonSafeEscapeEnteredWallMs <= 0L) {
                FishLiveStore.nonSafeEscapeEnteredWallMs = nowWall
            }
        } else {
            FishLiveStore.nonSafeEscapeEnteredWallMs = 0L
        }

        val out = LiveStateMachine.evaluate(
            LiveTickInput(
                nowMs = nowWall,
                dtSec = dtSec,
                minuteOfDay = FishLiveStore.minuteOfDay(nowWall),
                config = cfg,
                signals = signals,
                connectingUntilMs = FishLiveStore.connectingUntilWallMs,
                textWindowUntilMs = FishLiveStore.textWindowUntilWallMs,
                textQuotaRemainingSec = remainingText,
                lastLiveOnlineMs = FishLiveStore.lastLiveOnlineWallMs,
                lastAutoPullMs = FishLiveStore.lastAutoPullWallMs,
                lastHeadsetRecallMs = FishLiveStore.lastHeadsetRecallWallMs,
                automatorRunning = GeminiLiveAutomator.isRunning(),
                isSafeForeground = safeFront,
                scheduleMode = FishLiveStore.dafeiyuScheduleMode,
                scheduleModeUntilMs = FishLiveStore.dafeiyuScheduleUntilMs,
                scheduleModeReason = FishLiveStore.dafeiyuScheduleReason,
                geminiTextEnteredAtMs = FishLiveStore.geminiTextEnteredWallMs,
                geminiTextFreeUntilMs = FishLiveStore.geminiTextFreeUntilWallMs,
                geminiTextLaunchGraceUntilMs = FishLiveStore.geminiTextLaunchGraceUntilWallMs,
                nonSafeEscapeEnteredAtMs = FishLiveStore.nonSafeEscapeEnteredWallMs,
            ),
        )

        if (out.clearConnectingWindow) FishLiveStore.clearConnectingWindow()
        if (out.clearTextWindow) FishLiveStore.textWindowUntilWallMs = 0L

        val prevState = FishLiveStore.currentState
        FishLiveStore.currentState = out.state
        FishLiveStore.currentReason = out.reason

        if (out.state == KeeperState.LIVE_ONLINE) {
            FishLiveStore.geminiTextLaunchGraceUntilWallMs = 0L
            FishLiveStore.geminiTextFreeUntilWallMs = 0L
            if (prevState != KeeperState.LIVE_ONLINE || signals.voicePlayback) {
                FishLiveStore.lastVoiceActivityWallMs = nowWall
            }
            FishLiveStore.lastLiveOnlineWallMs = nowWall
            if (cfg.keepScreenAwakeInLive) ensureCpuWakeLock() else releaseCpuWakeLock()
            if (out.accrueEffectiveSec > 0 || out.accrueMutedPausedSec > 0) {
                FishLiveStore.updateLedger(this, persist = false) {
                    it.onTickOnline(
                        day = day,
                        nowWall = nowWall,
                        addEffectiveSec = out.accrueEffectiveSec,
                        addMutedPausedSec = out.accrueMutedPausedSec,
                        modeKind = signals.modeKind(),
                        textQuotaRatio = cfg.textQuotaRatio,
                    )
                }
            }
            when (
                val hb = SilenceKeepalivePolicy.decideHeartbeat(
                    nowMs = nowWall,
                    cfg = cfg,
                    state = out.state,
                    signals = signals,
                    lastVoiceActivityMs = FishLiveStore.lastVoiceActivityWallMs,
                    lastHeartbeatMs = FishLiveStore.lastSilenceHeartbeatWallMs,
                )
            ) {
                is SilenceHeartbeatAction.SPEAK_KEEPALIVE_TO_MIC -> {
                    FishLiveStore.lastSilenceHeartbeatWallMs = nowWall
                    FishLiveStore.lastVoiceActivityWallMs = nowWall
                    playKeepaliveNoFocus(this, hb.phrase)
                }
                is SilenceHeartbeatAction.HEADSET_NUDGE -> {
                    FishLiveStore.lastSilenceHeartbeatWallMs = nowWall
                    FishLiveStore.lastVoiceActivityWallMs = nowWall
                    playKeepaliveNoFocus(this, hb.phrase)
                }
                SilenceHeartbeatAction.NONE -> Unit
            }
            if (cfg.cueCapsuleEnabled && signals.screenOn) {
                CueCapsuleOverlay.showOrUpdate(this, keepScreenOn = cfg.keepScreenAwakeInLive)
            } else {
                CueCapsuleOverlay.dismiss()
            }
        } else {
            releaseCpuWakeLock()
            CueCapsuleOverlay.dismiss()
            if (out.spendTextQuotaSec > 0) {
                FishLiveStore.updateLedger(this, persist = false) {
                    it.consumeTextQuota(day, out.spendTextQuotaSec)
                }
            }
            val transientGrace = out.reason == "drop_grace_window" || out.reason == "in_gemini_awaiting_visual"
            if (ledgerBefore.activeSession.active && out.state != KeeperState.CONNECTING && !transientGrace) {
                var ended: io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveSessionRecord? = null
                FishLiveStore.updateLedger(this, persist = true) {
                    val pair = it.endSessionIfNeeded(nowWall, dropReason = out.reason, minValidSessionSec = 15)
                    ended = pair.second
                    pair.first
                }
                val sess = ended
                if (sess != null && sess.effectiveSec >= cfg.postLiveMinSessionSec) {
                    val harvested = LiveA11yService.latestHarvestedBlock?.rawText
                    FishLiveStatsSender.broadcastNow(this, closingNote = harvested.orEmpty(), force = true)
                    if (!FishLiveStore.latestDafeiyuStatus.reachable) {
                        PostLiveHarvestOverlay.show(this, sess, harvested)
                    }
                } else {
                    FishLiveStatsSender.broadcastNow(this)
                }
            }
        }

        when (out.action) {
            KeeperAction.PULL_LIVE -> {
                FishLiveStore.updateLedger(this, persist = false) { it.recordPullOrLock(day) }
                pulseHaptic(120L)
                GeminiLauncher.launch(this)
            }
            KeeperAction.RECONNECT_LIVE_DIRECT -> {
                FishLiveStore.updateLedger(this, persist = false) { it.recordPullOrLock(day) }
                pulseHaptic(120L)
                GeminiLauncher.launch(this, directLive = true, skipClipboardAndBrief = true)
            }
            KeeperAction.HEADSET_ACOUSTIC_RECALL -> {
                FishLiveStore.lastHeadsetRecallWallMs = nowWall
                playHeadsetRecallChimeAndSpeak(this, "Gemini Live 已断麦，请亮屏切回语音")
            }
            KeeperAction.WAKE_AND_RECONNECT_OR_ALERT -> {
                FishLiveStore.lastHeadsetRecallWallMs = nowWall
                handleScreenOffSilenceDrop(out.reason)
            }
            KeeperAction.SHOW_DROP_LOCK -> {
                if (!FishLiveStore.ownUiResumed &&
                    !signals.inGeminiPkg &&
                    nowWall - lastDropLockShownWallMs >= 2_500L &&
                    !FishLiveStore.isInConnectingWindow() &&
                    !FishLiveStore.isInTextLaunchGrace(nowWall)
                ) {
                    lastDropLockShownWallMs = nowWall
                    FishLiveStore.updateLedger(this, persist = false) { it.recordPullOrLock(day) }
                    pulseHaptic(160L)
                    val i = Intent(this, DropLockActivity::class.java).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                        putExtra("reason", out.reason)
                    }
                    if (LiveA11yService.instance?.launchIntent(i) != true) {
                        runCatching { startActivity(i) }
                    }
                }
            }
            KeeperAction.NONE -> Unit
        }

        if (nowElapsed - lastFishProbeElapsedMs >= 45_000L) {
            lastFishProbeElapsedMs = nowElapsed
            val fishSt = DafeiyuEngineHealer.probeStatus(this)
            FishLiveStore.latestDafeiyuStatus = fishSt
            val recent = synchronized(FishLiveStore.recentEngineHealWalls) { FishLiveStore.recentEngineHealWalls.toList() }
            val healDec = EngineHealPolicy.decide(
                EngineHealInput(
                    nowWall = nowWall,
                    minuteOfDay = FishLiveStore.minuteOfDay(nowWall),
                    config = cfg,
                    keeperState = out.state,
                    screenOn = signals.screenOn,
                    engineStatus = fishSt,
                    recentHealWalls = recent,
                ),
            )
            if (healDec.shouldHeal) {
                DafeiyuEngineHealer.healNow(this, manual = false)
            }
        }
        if (nowElapsed - lastLedgerFlushElapsedMs >= 20_000L) {
            lastLedgerFlushElapsedMs = nowElapsed
            FishLiveStore.persistLedgerNow(this)
            FishLiveStatsSender.broadcastNow(this)
        }
        if (prevState != out.state || nowElapsed - lastNotifUpdateElapsedMs >= 5_000L) {
            lastNotifUpdateElapsedMs = nowElapsed
            val nm = getSystemService(NotificationManager::class.java)
            nm?.notify(NOTIF_ID, buildNotification())
        }
        FishLiveStore.notifyChanged()
    }

    private fun ensureCpuWakeLock() {
        val wl = cpuWakeLock
        if (wl != null && wl.isHeld) return
        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return
        runCatching {
            val lock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "fishlive:keepalive").apply {
                setReferenceCounted(false)
            }
            lock.acquire(30 * 60_000L)
            cpuWakeLock = lock
        }
    }

    private fun releaseCpuWakeLock() {
        val wl = cpuWakeLock ?: return
        cpuWakeLock = null
        runCatching {
            if (wl.isHeld) wl.release()
        }
    }

    @Suppress("DEPRECATION")
    private fun pulseHaptic(durationMs: Long) {
        runCatching {
            val vib = if (Build.VERSION.SDK_INT >= 31) {
                (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
            } else {
                getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            }
            if (vib != null && vib.hasVibrator()) {
                vib.vibrate(VibrationEffect.createOneShot(durationMs, VibrationEffect.DEFAULT_AMPLITUDE))
            }
        }
    }

    @Suppress("DEPRECATION")
    private fun handleScreenOffSilenceDrop(reason: String) {
        runCatching {
            val vib = if (Build.VERSION.SDK_INT >= 31) {
                (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
            } else {
                getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            }
            if (vib != null && vib.hasVibrator()) {
                vib.vibrate(VibrationEffect.createWaveform(longArrayOf(0L, 160L, 120L, 200L), -1))
            }
        }
        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
        runCatching {
            pm?.newWakeLock(
                PowerManager.SCREEN_BRIGHT_WAKE_LOCK or PowerManager.ACQUIRE_CAUSES_WAKEUP,
                "fishlive:drop_wake",
            )?.acquire(8_000L)
        }
        val km = getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
        val locked = km?.isKeyguardLocked == true
        if (!locked) {
            playKeepaliveNoFocus(this, "Live 静默断开了，正在自动续连")
            GeminiLauncher.launch(this, directLive = true, skipClipboardAndBrief = true)
        } else {
            playHeadsetRecallChimeAndSpeak(this, "Gemini Live 因静默自动断开了，请点亮屏幕恢复")
            val i = Intent(this, DropLockActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                putExtra("reason", reason)
            }
            if (LiveA11yService.instance?.launchIntent(i) != true) {
                runCatching { startActivity(i) }
            }
        }
    }

    private fun startForegroundCompat(notification: Notification) {
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIF_ID, notification)
        }
    }

    private fun ensureChannel() {
        val nm = getSystemService(NotificationManager::class.java) ?: return
        if (nm.getNotificationChannel(CHANNEL_ID) == null) {
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL_ID, "语锚Live 常驻接管状态", NotificationManager.IMPORTANCE_LOW).apply {
                    setShowBadge(false)
                },
            )
        }
    }

    private fun buildNotification(): Notification {
        val day = FishLiveStore.todayKey()
        val ledger = FishLiveStore.ledger(this)
        val summary = ledger.summaryFor(day)
        val curStreak = if (ledger.activeSession.active) SessionLedger.formatDuration(ledger.activeSession.effectiveSec) else "0s"
        val todayTotal = SessionLedger.formatDuration(summary.totalEffectiveSec)
        val stLabel = FishLiveStore.currentState.label

        val openMain = PendingIntent.getActivity(
            this, 1, Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val directLivePi = PendingIntent.getActivity(
            this, 2,
            Intent(this, QuickLaunchActivity::class.java).setAction(QuickLaunchActivity.ACTION_DIRECT_LIVE),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val injectLivePi = PendingIntent.getActivity(
            this, 3,
            Intent(this, QuickLaunchActivity::class.java).setAction(QuickLaunchActivity.ACTION_INJECT_LIVE),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val pausePi = PendingIntent.getService(
            this, 4,
            Intent(this, LiveKeeperService::class.java).setAction(ACTION_PAUSE_10M),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

        return Notification.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_live)
            .setContentTitle("$stLabel · 本次 $curStreak")
            .setContentText("今日真Live $todayTotal ｜ 被拽 ${summary.pullCount}次")
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(openMain)
            .addAction(Notification.Action.Builder(null, "⚡直冲Live", directLivePi).build())
            .addAction(Notification.Action.Builder(null, "📋灌料进", injectLivePi).build())
            .addAction(Notification.Action.Builder(null, "⏸休战10m", pausePi).build())
            .build()
    }

    companion object {
        private const val CHANNEL_ID = "fish-live-keeper"
        private const val NOTIF_ID = 7600
        private const val ACTION_PAUSE_10M = "io.github.ccch1mneyyy.dsh_app.fish.live.PAUSE_10M"
        private val SAFE_SYSTEM_PKGS = setOf(
            "com.android.phone",
            "com.android.incallui",
            "com.android.dialer",
            "com.google.android.dialer",
            "com.android.server.telecom",
        )

        @Volatile var isRunning: Boolean = false
            private set
        @Volatile private var tts: TextToSpeech? = null
        @Volatile private var audioFocusReq: AudioFocusRequest? = null

        fun ensureRunning(context: Context) {
            val app = context.applicationContext ?: context
            val intent = Intent(app, LiveKeeperService::class.java)
            runCatching {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    app.startForegroundService(intent)
                } else {
                    app.startService(intent)
                }
            }
        }

        fun silenceTtsAndReleaseFocus(context: Context) {
            runCatching { tts?.stop() }
            val am = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                audioFocusReq?.let { runCatching { am.abandonAudioFocusRequest(it) } }
                audioFocusReq = null
            }
        }

        fun playKeepaliveNoFocus(context: Context, line: String) {
            val app = context.applicationContext ?: context
            if (line.isBlank()) return
            val speakBody = {
                val engine = tts
                if (engine != null) {
                    val attrs = AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build()
                    engine.setAudioAttributes(attrs)
                    engine.speak(line, TextToSpeech.QUEUE_FLUSH, null, "keepalive_${System.currentTimeMillis()}")
                }
            }
            if (tts == null) {
                tts = TextToSpeech(app) { status ->
                    if (status == TextToSpeech.SUCCESS) {
                        tts?.language = Locale.CHINESE
                        speakBody()
                    }
                }
            } else {
                speakBody()
            }
        }

        fun playHeadsetRecallChimeAndSpeak(context: Context, line: String) {
            val app = context.applicationContext ?: context
            runCatching {
                val tg = ToneGenerator(AudioManager.STREAM_NOTIFICATION, 55)
                tg.startTone(ToneGenerator.TONE_PROP_BEEP, 180)
                Handler(Looper.getMainLooper()).postDelayed({ runCatching { tg.release() } }, 350L)
            }
            val am = app.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && am != null) {
                val attrs = AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ASSISTANCE_ACCESSIBILITY)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build()
                val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                    .setAudioAttributes(attrs)
                    .build()
                audioFocusReq = req
                am.requestAudioFocus(req)
            }
            if (tts == null) {
                tts = TextToSpeech(app) { status ->
                    if (status == TextToSpeech.SUCCESS) {
                        tts?.language = Locale.CHINESE
                        speakNow(app, line)
                    }
                }
            } else {
                speakNow(app, line)
            }
        }

        private fun speakNow(app: Context, line: String) {
            val engine = tts ?: return
            engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(utteranceId: String?) = Unit
                override fun onDone(utteranceId: String?) = silenceTtsAndReleaseFocus(app)
                @Deprecated("Deprecated in Java")
                override fun onError(utteranceId: String?) = silenceTtsAndReleaseFocus(app)
            })
            engine.speak(line, TextToSpeech.QUEUE_FLUSH, null, "headset_recall_${System.currentTimeMillis()}")
        }
    }
}
