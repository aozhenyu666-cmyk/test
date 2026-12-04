package io.github.ccch1mneyyy.dsh_app.fish.live.service

import android.app.AppOpsManager
import android.app.usage.NetworkStats
import android.app.usage.NetworkStatsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.pm.PackageManager
import android.hardware.camera2.CameraManager
import android.hardware.display.DisplayManager
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.media.AudioPlaybackConfiguration
import android.media.AudioRecordingConfiguration
import android.net.ConnectivityManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.Process
import android.os.SystemClock
import android.view.Display
import io.github.ccch1mneyyy.dsh_app.fish.live.a11y.LiveA11yService
import io.github.ccch1mneyyy.dsh_app.fish.live.core.FgsStateReducer
import io.github.ccch1mneyyy.dsh_app.fish.live.core.GeminiNodeMatcher
import io.github.ccch1mneyyy.dsh_app.fish.live.core.KernelAppOpsResult
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveSignalsSnapshot
import io.github.ccch1mneyyy.dsh_app.fish.live.core.ShizukuDumpsysParser
import io.github.ccch1mneyyy.dsh_app.fish.live.core.SystemWindowSignalMatcher
import io.github.ccch1mneyyy.dsh_app.fish.live.data.FishLiveStore
import java.util.Calendar
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import rikka.shizuku.Shizuku

/**
 * 三层立体硬件/系统信号引擎（零后台常驻 shell 守护，户外无 Shizuku 自动无缝降级）：
 * - Tier 1 (内核级铁证): Shizuku `cmd appops get <gemini> RECORD_AUDIO / CAMERA / PROJECT_MEDIA`
 * - Tier 2 (系统服务级): `UsageStatsManager` Gemini 前台服务事件 + `NetworkStatsManager` 实时流量增量
 * - Tier 3 (原生免权层): 无障碍全窗口雷达（状态栏共享屏胶囊/悬浮球）+ 通知监听 + 硬件录音/播放/相机/虚拟屏回调
 */
object LiveSignalEngine {
    private val main = Handler(Looper.getMainLooper())
    private val watchersRegistered = AtomicBoolean(false)
    private val shizukuRefreshing = AtomicBoolean(false)
    private val fgsRefreshing = AtomicBoolean(false)
    private val trafficRefreshing = AtomicBoolean(false)
    private val busyCameras = ConcurrentHashMap.newKeySet<String>()
    private val probeExecutor by lazy {
        Executors.newSingleThreadExecutor { r ->
            Thread(r, "YumaoSignalProbe").apply { isDaemon = true }
        }
    }

    @Volatile private var listener: (() -> Unit)? = null
    @Volatile private var lastActiveMediaElapsedMs: Long = 0L
    @Volatile private var notifOnlySinceElapsedMs: Long = 0L
    @Volatile private var lastGeminiContextElapsedMs: Long = 0L

    @Volatile private var cachedKernel = KernelAppOpsResult()
    @Volatile private var lastShizukuProbeElapsedMs: Long = 0L
    @Volatile private var cameraCallbackEvents: Int = 0
    @Volatile private var lastVoicePlaybackCallbackElapsedMs: Long = 0L
    @Volatile private var cachedGeminiFgsActive: Boolean = false
    @Volatile private var lastFgsProbeElapsedMs: Long = 0L
    @Volatile private var lastFgsQueryWallMs: Long = 0L
    @Volatile private var cachedGeminiNetActive: Boolean = false
    @Volatile private var cachedGeminiNetBytesDelta: Long = 0L
    @Volatile private var lastTrafficProbeElapsedMs: Long = 0L
    @Volatile private var lastTrafficTotalBytes: Long = -1L
    @Volatile private var lastTrafficDayKey: String = ""
    @Volatile private var lastTrafficPositiveElapsedMs: Long = 0L
    @Volatile private var cachedUsageFrontPackage: String = ""
    @Volatile private var cachedUsageFrontElapsedMs: Long = 0L

    private const val EVENT_ACTIVITY_RESUMED = 1
    private const val GEMINI_CONTEXT_TTL_MS = 45 * 60_000L
    private const val SHIZUKU_INTERVAL_SCREEN_ON_MS = 8_000L
    private const val SHIZUKU_INTERVAL_SCREEN_OFF_MS = 20_000L
    private const val FGS_INTERVAL_MS = 10_000L
    private const val TRAFFIC_INTERVAL_MS = 20_000L
    private const val TRAFFIC_HOLD_ACTIVE_MS = 65_000L
    private const val SHIZUKU_CACHE_VALID_MS = 35_000L

    private val SCREEN_SHARE_TEXT_MARKERS = listOf(
        "正在共享屏幕",
        "停止共享",
        "停止屏幕共享",
        "屏幕共享中",
        "sharing your screen",
        "stop sharing",
    )

    fun setOnSignalChanged(cb: (() -> Unit)?) {
        listener = cb
    }

    fun notifySignalChanged(context: Context) {
        val cb = listener ?: return
        main.post { runCatching { cb() } }
    }

    fun isShizukuBinderAlive(): Boolean = runCatching {
        Shizuku.pingBinder() || Shizuku.getBinder()?.isBinderAlive == true
    }.getOrDefault(false)

    fun isShizukuPermissionGranted(): Boolean = runCatching {
        isShizukuBinderAlive() && Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED
    }.getOrDefault(false)

    fun requestShizukuPermission(requestCode: Int = 1002): Boolean = runCatching {
        if (!isShizukuBinderAlive()) return@runCatching false
        if (Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED) return@runCatching true
        Shizuku.requestPermission(requestCode)
        true
    }.getOrDefault(false)

    fun hasUsageStatsAccess(context: Context): Boolean = runCatching {
        val ops = context.getSystemService(Context.APP_OPS_SERVICE) as? AppOpsManager ?: return@runCatching false
        @Suppress("DEPRECATION")
        val mode = ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
        mode == AppOpsManager.MODE_ALLOWED
    }.getOrDefault(false)

    fun ensureWatchers(context: Context) {
        if (!watchersRegistered.compareAndSet(false, true)) return
        val appCtx = context.applicationContext ?: context
        runCatching {
            val cm = appCtx.getSystemService(Context.CAMERA_SERVICE) as? CameraManager
            cm?.registerAvailabilityCallback(
                object : CameraManager.AvailabilityCallback() {
                    override fun onCameraUnavailable(cameraId: String) {
                        cameraCallbackEvents++
                        if (busyCameras.add(cameraId)) notifySignalChanged(appCtx)
                    }

                    override fun onCameraAvailable(cameraId: String) {
                        cameraCallbackEvents++
                        if (busyCameras.remove(cameraId)) notifySignalChanged(appCtx)
                    }
                },
                main,
            )
        }.onFailure { watchersRegistered.set(false) }

        runCatching {
            val dm = appCtx.getSystemService(Context.DISPLAY_SERVICE) as? DisplayManager
            dm?.registerDisplayListener(
                object : DisplayManager.DisplayListener {
                    override fun onDisplayAdded(displayId: Int) = notifySignalChanged(appCtx)
                    override fun onDisplayRemoved(displayId: Int) = notifySignalChanged(appCtx)
                    override fun onDisplayChanged(displayId: Int) = notifySignalChanged(appCtx)
                },
                main,
            )
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            runCatching {
                val am = appCtx.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
                am?.registerAudioRecordingCallback(
                    object : AudioRecordingConfigurationCallbackAdapter() {
                        override fun onRecordingConfigChanged(configs: MutableList<AudioRecordingConfiguration>?) {
                            notifySignalChanged(appCtx)
                        }
                    },
                    main,
                )
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            runCatching {
                val am = appCtx.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
                am?.registerAudioPlaybackCallback(
                    object : AudioManager.AudioPlaybackCallback() {
                        override fun onPlaybackConfigChanged(configs: MutableList<AudioPlaybackConfiguration>?) {
                            val nowElapsed = SystemClock.elapsedRealtime()
                            val inGem = GeminiNodeMatcher.isGeminiPackage(LiveA11yService.latestFrontPackage)
                            val recentGem = inGem || cachedGeminiFgsActive ||
                                (lastGeminiContextElapsedMs > 0L && (nowElapsed - lastGeminiContextElapsedMs) <= GEMINI_CONTEXT_TTL_MS)
                            val hit = configs?.any { cfg -> isLivePlaybackUsage(cfg.audioAttributes.usage, recentGem) } == true
                            if (hit) {
                                lastVoicePlaybackCallbackElapsedMs = nowElapsed
                                notifySignalChanged(appCtx)
                            }
                        }
                    },
                    main,
                )
            }
        }
    }

    private fun isLivePlaybackUsage(usage: Int, geminiContextActive: Boolean): Boolean =
        usage == AudioAttributes.USAGE_VOICE_COMMUNICATION ||
            usage == AudioAttributes.USAGE_ASSISTANT ||
            usage == AudioAttributes.USAGE_VOICE_COMMUNICATION_SIGNALLING ||
            (usage == AudioAttributes.USAGE_MEDIA && geminiContextActive)

    fun forceRefreshNow(context: Context) {
        val appCtx = context.applicationContext ?: context
        ensureWatchers(appCtx)
        lastShizukuProbeElapsedMs = 0L
        lastFgsProbeElapsedMs = 0L
        lastTrafficProbeElapsedMs = 0L
        LiveA11yService.instance?.refreshWindowSignals(force = true)
        LiveNotifListenerService.requestRebindIfEnabled(appCtx, force = true)
        refreshAsyncProbesIfDue(appCtx, screenOn = true, usageGranted = hasUsageStatsAccess(appCtx))
        notifySignalChanged(appCtx)
    }

    private abstract class AudioRecordingConfigurationCallbackAdapter : AudioManager.AudioRecordingCallback()

    private fun refreshAsyncProbesIfDue(context: Context, screenOn: Boolean, usageGranted: Boolean) {
        val appCtx = context.applicationContext ?: context
        val nowElapsed = SystemClock.elapsedRealtime()

        val shizukuGap = if (screenOn) SHIZUKU_INTERVAL_SCREEN_ON_MS else SHIZUKU_INTERVAL_SCREEN_OFF_MS
        if (nowElapsed - lastShizukuProbeElapsedMs >= shizukuGap && shizukuRefreshing.compareAndSet(false, true)) {
            lastShizukuProbeElapsedMs = nowElapsed
            probeExecutor.execute {
                try {
                    val res = runShizukuKernelProbe(appCtx, SystemClock.elapsedRealtime())
                    val prev = cachedKernel
                    cachedKernel = res
                    if (res.micRunning || res.cameraRunning || res.screenRunning) {
                        lastGeminiContextElapsedMs = SystemClock.elapsedRealtime()
                    }
                    if (res.available != prev.available ||
                        res.micRunning != prev.micRunning ||
                        res.cameraRunning != prev.cameraRunning ||
                        res.screenRunning != prev.screenRunning ||
                        res.sourceSummary != prev.sourceSummary
                    ) {
                        notifySignalChanged(appCtx)
                    }
                } finally {
                    shizukuRefreshing.set(false)
                }
            }
        }

        if (!usageGranted) {
            cachedGeminiFgsActive = false
            cachedGeminiNetActive = false
            cachedGeminiNetBytesDelta = 0L
            return
        }

        if (nowElapsed - lastFgsProbeElapsedMs >= FGS_INTERVAL_MS && fgsRefreshing.compareAndSet(false, true)) {
            lastFgsProbeElapsedMs = nowElapsed
            probeExecutor.execute {
                try {
                    probeGeminiFgsActive(appCtx)
                } finally {
                    fgsRefreshing.set(false)
                }
            }
        }

        if (nowElapsed - lastTrafficProbeElapsedMs >= TRAFFIC_INTERVAL_MS && trafficRefreshing.compareAndSet(false, true)) {
            lastTrafficProbeElapsedMs = nowElapsed
            probeExecutor.execute {
                try {
                    probeGeminiTrafficSync(appCtx)
                } finally {
                    trafficRefreshing.set(false)
                }
            }
        }
    }

    private fun runShizukuKernelProbe(context: Context, nowElapsed: Long): KernelAppOpsResult {
        val (raw, _) = ShizukuProbeClient.probeRaw(context)
        if (raw.isNullOrBlank()) {
            return KernelAppOpsResult(available = false, probedAtElapsedMs = nowElapsed)
        }
        return ShizukuDumpsysParser.parse(raw, nowElapsed)
    }

    private fun probeGeminiFgsActive(context: Context) {
        runCatching {
            val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return
            val nowWall = System.currentTimeMillis()
            val startWall = if (lastFgsQueryWallMs > 0L) {
                (lastFgsQueryWallMs - 2_000L).coerceAtLeast(nowWall - 30 * 60_000L)
            } else {
                nowWall - 30 * 60_000L
            }
            val events = usm.queryEvents(startWall, nowWall) ?: return
            val list = ArrayList<Pair<String, Int>>()
            var lastResumedPkg: String? = null
            val e = UsageEvents.Event()
            while (events.hasNextEvent()) {
                events.getNextEvent(e)
                if (e.eventType == FgsStateReducer.EVENT_FGS_START || e.eventType == FgsStateReducer.EVENT_FGS_STOP) {
                    val pkg = e.packageName ?: continue
                    list.add(pkg to e.eventType)
                } else if (e.eventType == EVENT_ACTIVITY_RESUMED) {
                    val pkg = e.packageName?.trim().orEmpty()
                    if (pkg.isNotEmpty() && !io.github.ccch1mneyyy.dsh_app.fish.live.core.SafeForegroundPolicy.isInputMethodPackage(pkg)) {
                        lastResumedPkg = pkg
                    }
                }
            }
            lastFgsQueryWallMs = nowWall
            if (!lastResumedPkg.isNullOrEmpty()) {
                cachedUsageFrontPackage = lastResumedPkg
                cachedUsageFrontElapsedMs = SystemClock.elapsedRealtime()
            }
            if (list.isNotEmpty()) {
                val next = FgsStateReducer.reduce(list, cachedGeminiFgsActive)
                if (next) {
                    lastGeminiContextElapsedMs = SystemClock.elapsedRealtime()
                }
                if (next != cachedGeminiFgsActive) {
                    cachedGeminiFgsActive = next
                    notifySignalChanged(context)
                }
            }
        }
    }

    @Suppress("DEPRECATION")
    private fun probeGeminiTrafficSync(context: Context) {
        runCatching {
            val nsm = context.getSystemService(Context.NETWORK_STATS_SERVICE) as? NetworkStatsManager ?: return
            val pm = context.packageManager
            val uids = GeminiNodeMatcher.GEMINI_PACKAGES.mapNotNull { pkg ->
                runCatching { pm.getApplicationInfo(pkg, 0).uid }.getOrNull()
            }.distinct()
            if (uids.isEmpty()) return
            val nowWall = System.currentTimeMillis()
            val nowElapsed = SystemClock.elapsedRealtime()
            val todayKey = FishLiveStore.todayKey(nowWall)
            if (todayKey != lastTrafficDayKey) {
                lastTrafficDayKey = todayKey
                lastTrafficTotalBytes = -1L
                lastTrafficPositiveElapsedMs = 0L
            }
            val startWall = Calendar.getInstance().apply {
                timeInMillis = nowWall
                set(Calendar.HOUR_OF_DAY, 0)
                set(Calendar.MINUTE, 0)
                set(Calendar.SECOND, 0)
                set(Calendar.MILLISECOND, 0)
            }.timeInMillis
            var totalBytes = 0L
            val bucket = NetworkStats.Bucket()
            for (uid in uids) {
                for (transport in intArrayOf(ConnectivityManager.TYPE_WIFI, ConnectivityManager.TYPE_MOBILE)) {
                    var stats: NetworkStats? = null
                    try {
                        stats = nsm.queryDetailsForUid(transport, null, startWall, nowWall, uid)
                        while (stats.hasNextBucket()) {
                            stats.getNextBucket(bucket)
                            totalBytes += (bucket.txBytes + bucket.rxBytes).coerceAtLeast(0L)
                        }
                    } catch (_: Throwable) {
                    } finally {
                        runCatching { stats?.close() }
                    }
                }
            }
            val prev = lastTrafficTotalBytes
            lastTrafficTotalBytes = totalBytes
            val delta = if (prev >= 0L && totalBytes >= prev) totalBytes - prev else 0L
            cachedGeminiNetBytesDelta = delta
            if (prev >= 0L && delta >= 2_048L) {
                lastTrafficPositiveElapsedMs = nowElapsed
            }
            val prevActive = cachedGeminiNetActive
            cachedGeminiNetActive = lastTrafficPositiveElapsedMs > 0L &&
                (nowElapsed - lastTrafficPositiveElapsedMs) <= TRAFFIC_HOLD_ACTIVE_MS
            if (cachedGeminiNetActive != prevActive) {
                notifySignalChanged(context)
            }
        }.onFailure {
            cachedGeminiNetActive = false
            cachedGeminiNetBytesDelta = 0L
        }
    }

    fun probe(context: Context, mutedPauseSec: Int = 60): LiveSignalsSnapshot {
        ensureWatchers(context)
        val appCtx = context.applicationContext ?: context
        LiveA11yService.instance?.refreshWindowSignals(force = false)
        LiveNotifListenerService.requestRebindIfEnabled(appCtx, force = false)

        val screenOn = runCatching {
            (appCtx.getSystemService(Context.POWER_SERVICE) as? PowerManager)?.isInteractive != false
        }.getOrDefault(true)
        val usageGranted = hasUsageStatsAccess(appCtx)
        refreshAsyncProbesIfDue(appCtx, screenOn, usageGranted)

        val nowElapsed = SystemClock.elapsedRealtime()
        val a11yFront = LiveA11yService.resolveCurrentFrontPackage().orEmpty()
        val usageFront = if (cachedUsageFrontElapsedMs > 0L && nowElapsed - cachedUsageFrontElapsedMs <= 15_000L) cachedUsageFrontPackage else ""
        val frontPkg = if (a11yFront.isNotEmpty()) a11yFront else usageFront
        val screenText = LiveA11yService.latestGeminiScreenText
        val geminiAppWinFresh = LiveA11yService.lastGeminiAppWindowElapsedMs > 0L &&
            (nowElapsed - LiveA11yService.lastGeminiAppWindowElapsedMs) <= 2_500L
        val inGemini = GeminiNodeMatcher.isGeminiPackage(frontPkg) || geminiAppWinFresh
        val uiLive = GeminiNodeMatcher.isActiveLiveUiText(frontPkg, screenText)
        val shareText = inGemini && !screenText.isNullOrBlank() &&
            SCREEN_SHARE_TEXT_MARKERS.any { screenText.lowercase().contains(it) }

        val notif = LiveNotifListenerService.state
        val notifConnected = LiveNotifListenerService.isConnectedNow()
        val a11yBound = LiveA11yService.isBound()
        val a11yShareChip = LiveA11yService.latestSystemShareChipActive
        val a11yCamChip = LiveA11yService.latestSystemCameraChipActive
        val a11yGeminiOverlay = LiveA11yService.latestGeminiOverlayActive

        val kernelRaw = cachedKernel
        val kernelFresh = kernelRaw.available && (nowElapsed - kernelRaw.probedAtElapsedMs <= SHIZUKU_CACHE_VALID_MS)
        val kernelMic = kernelFresh && kernelRaw.micRunning
        val kernelCam = kernelFresh && kernelRaw.cameraRunning
        val kernelScreen = kernelFresh && kernelRaw.screenRunning

        if (inGemini || notif.geminiLiveNotif || cachedGeminiFgsActive || a11yGeminiOverlay ||
            kernelMic || kernelCam || kernelScreen
        ) {
            lastGeminiContextElapsedMs = nowElapsed
        }
        val a11yGeminiRecent = LiveA11yService.lastGeminiSeenElapsedMs > 0L &&
            (nowElapsed - LiveA11yService.lastGeminiSeenElapsedMs) <= GEMINI_CONTEXT_TTL_MS
        val engineGeminiRecent = lastGeminiContextElapsedMs > 0L &&
            (nowElapsed - lastGeminiContextElapsedMs) <= GEMINI_CONTEXT_TTL_MS
        val recentGeminiContext = inGemini || a11yGeminiRecent || engineGeminiRecent

        val am = appCtx.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        val audioInComm = runCatching {
            am != null && (am.mode == AudioManager.MODE_IN_COMMUNICATION || am.mode == AudioManager.MODE_IN_CALL)
        }.getOrDefault(false)
        val micRecording = runCatching {
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && am != null && am.activeRecordingConfigurations.isNotEmpty()
        }.getOrDefault(false)
        val voicePlaybackNow = runCatching {
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && am != null &&
                am.activePlaybackConfigurations.any { cfg ->
                    isLivePlaybackUsage(cfg.audioAttributes.usage, inGemini || recentGeminiContext || cachedGeminiFgsActive)
                }
        }.getOrDefault(false)
        val voicePlayback = voicePlaybackNow ||
            (lastVoicePlaybackCallbackElapsedMs > 0L && (nowElapsed - lastVoicePlaybackCallbackElapsedMs) <= 4_000L)

        val headset = runCatching {
            if (am == null) false else am.getDevices(AudioManager.GET_DEVICES_OUTPUTS).any {
                it.type == AudioDeviceInfo.TYPE_WIRED_HEADSET ||
                    it.type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES ||
                    it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO ||
                    it.type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP ||
                    (Build.VERSION.SDK_INT >= 31 && it.type == AudioDeviceInfo.TYPE_BLE_HEADSET)
            }
        }.getOrDefault(false)

        val virtualDisplay = runCatching {
            val dm = appCtx.getSystemService(Context.DISPLAY_SERVICE) as? DisplayManager ?: return@runCatching false
            dm.displays.any { d ->
                if (d.displayId == Display.DEFAULT_DISPLAY || d.state == Display.STATE_OFF) return@any false
                val n = d.name.orEmpty().lowercase()
                n.contains("screen") || n.contains("projection") || n.contains("cast") ||
                    n.contains("gemini") || n.contains("media_projection") ||
                    n.contains("webrtc") || n.contains("live") || n.contains("mirror") ||
                    n.contains("record") || n.contains("capture") ||
                    (d.flags and Display.FLAG_PRESENTATION) != 0
            }
        }.getOrDefault(false)

        val cameraBusy = busyCameras.isNotEmpty()
        val effectiveCameraBusy = if (kernelFresh) kernelCam else cameraBusy
        val otherComm = SystemWindowSignalMatcher.isOtherCommForeground(frontPkg)
        val perceptionHealthy = kernelFresh || notifConnected || usageGranted || a11yBound
        val probeTier = when {
            kernelFresh -> "kernel_shizuku"
            cachedGeminiFgsActive || cachedGeminiNetActive -> "fgs_traffic"
            a11yBound -> "a11y_window"
            else -> "hardware_notif"
        }

        val hasRealHardwareActivity = kernelMic || kernelCam || kernelScreen ||
            micRecording || voicePlayback || audioInComm || effectiveCameraBusy ||
            virtualDisplay || shareText || a11yShareChip || a11yCamChip || cachedGeminiNetActive

        if (hasRealHardwareActivity) {
            lastActiveMediaElapsedMs = nowElapsed
            notifOnlySinceElapsedMs = 0L
        } else if (notif.geminiLiveNotif) {
            if (notifOnlySinceElapsedMs == 0L) notifOnlySinceElapsedMs = nowElapsed
        } else {
            notifOnlySinceElapsedMs = 0L
        }

        val mutedSuspect = notif.geminiLiveNotif &&
            !hasRealHardwareActivity &&
            notifOnlySinceElapsedMs > 0L &&
            (nowElapsed - notifOnlySinceElapsedMs) >= mutedPauseSec.coerceIn(15, 300) * 1000L

        return LiveSignalsSnapshot(
            micRecording = micRecording || kernelMic,
            voicePlayback = voicePlayback,
            audioInComm = audioInComm,
            cameraInUse = effectiveCameraBusy,
            virtualDisplayActive = virtualDisplay,
            geminiNotifActive = notif.geminiLiveNotif,
            screenCastNotifActive = notif.screenCastNotif,
            cameraNotifActive = notif.cameraNotif,
            uiLiveActive = uiLive,
            screenShareText = shareText,
            inGeminiPkg = inGemini,
            screenOn = screenOn,
            headsetConnected = headset,
            frontPackage = frontPkg,
            mutedIdleSuspect = mutedSuspect,
            kernelAvailable = kernelFresh,
            kernelMicRunning = kernelMic,
            kernelCameraRunning = kernelCam,
            kernelScreenRunning = kernelScreen,
            geminiFgsActive = cachedGeminiFgsActive,
            geminiNetActive = cachedGeminiNetActive,
            geminiNetBytesDelta = cachedGeminiNetBytesDelta,
            a11yScreenShareChip = a11yShareChip,
            a11yCameraChip = a11yCamChip,
            a11yGeminiOverlayActive = a11yGeminiOverlay,
            recentGeminiContext = recentGeminiContext,
            otherCommForeground = otherComm,
            notifListenerConnected = notifConnected,
            usageStatsGranted = usageGranted,
            a11yBound = a11yBound,
            perceptionHealthy = perceptionHealthy,
            probeTier = probeTier,
            kernelSourceSummary = if (kernelFresh) kernelRaw.sourceSummary else "",
        )
    }

    fun formatXRayReport(context: Context): String {
        val appCtx = context.applicationContext ?: context
        LiveA11yService.instance?.refreshWindowSignals(force = true)
        val cfg = FishLiveStore.config(appCtx)
        val snap = probe(appCtx, cfg.mutedPauseSec)
        val am = appCtx.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        val audioMode = runCatching { am?.mode ?: -1 }.getOrDefault(-1)
        val recCount = runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) am?.activeRecordingConfigurations?.size ?: -1 else -1
        }.getOrDefault(-1)
        val playCount = runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) am?.activePlaybackConfigurations?.size ?: -1 else -1
        }.getOrDefault(-1)
        val dm = appCtx.getSystemService(Context.DISPLAY_SERVICE) as? DisplayManager
        val displayNames = runCatching {
            dm?.displays?.joinToString("; ") { "${it.displayId}:${it.name}(state=${it.state},flags=${it.flags})" }.orEmpty()
        }.getOrDefault("")
        val shizukuAlive = isShizukuBinderAlive()
        val shizukuGranted = isShizukuPermissionGranted()

        return buildString {
            appendLine("=== 语锚Live 信号 X 光诊断 ===")
            appendLine("state=${FishLiveStore.currentState.name} reason=${FishLiveStore.currentReason} checkMode=${cfg.checkMode} probeTier=${snap.probeTier}")
            appendLine("satisfied=${snap.satisfiedFor(cfg.checkMode)} voiceLive=${snap.voiceLiveActive} screenShare=${snap.screenShareActive} camera=${snap.cameraLiveActive}")
            appendLine("perceptionHealthy=${snap.perceptionHealthy} a11yBound=${snap.a11yBound} notifConnected=${snap.notifListenerConnected} usageStats=${snap.usageStatsGranted}")
            appendLine("shizukuAlive=$shizukuAlive shizukuGranted=$shizukuGranted shizukuStatus=${ShizukuProbeClient.lastStatus} shizukuErr=${ShizukuProbeClient.lastError.ifBlank { "none" }}")
            appendLine("kernelFresh=${snap.kernelAvailable} kernelSrc=${snap.kernelSourceSummary.ifBlank { "none" }} kMic=${snap.kernelMicRunning} kCam=${snap.kernelCameraRunning} kScreen=${snap.kernelScreenRunning}")
            appendLine("camCbEvents=$cameraCallbackEvents busyCameras=${busyCameras.joinToString(",").ifBlank { "none" }} a11yCamChip=${snap.a11yCameraChip}")
            appendLine("fgs=${snap.geminiFgsActive} netActive=${snap.geminiNetActive} netDelta=${snap.geminiNetBytesDelta}B recentGemini=${snap.recentGeminiContext}")
            appendLine("front=${snap.frontPackage} inGemini=${snap.inGeminiPkg} otherComm=${snap.otherCommForeground} screenOn=${snap.screenOn} headset=${snap.headsetConnected}")
            appendLine("audioMode=$audioMode audioInComm=${snap.audioInComm} micRec=${snap.micRecording}(cnt=$recCount) play=$playCount voicePlay=${snap.voicePlayback}")
            appendLine("a11yShareChip=${snap.a11yScreenShareChip} a11yGeminiOverlay=${snap.a11yGeminiOverlayActive} uiLive=${snap.uiLiveActive} shareText=${snap.screenShareText}")
            appendLine("notif: gemini=${snap.geminiNotifActive} cast=${snap.screenCastNotifActive} cam=${snap.cameraNotifActive}")
            appendLine("displays: ${displayNames.ifBlank { "none" }}")
            appendLine("a11yWindows: ${LiveA11yService.latestWindowDebugSummary.ifBlank { "none" }}")
            appendLine("sysUiSample: ${LiveA11yService.latestSystemUiSample.ifBlank { "none" }}")
            appendLine("shizukuRawSnippet:")
            appendLine(ShizukuProbeClient.lastRawSnippet.take(600).ifBlank { "  (empty)" })
            appendLine("notifRaw(${LiveNotifListenerService.latestNotifDebugLines.size}):")
            if (LiveNotifListenerService.latestNotifDebugLines.isEmpty()) {
                appendLine("  (empty)")
            } else {
                LiveNotifListenerService.latestNotifDebugLines.forEach { appendLine("  - $it") }
            }
        }.trim()
    }
}
