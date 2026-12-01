package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.proactive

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
import android.media.AudioManager
import android.media.AudioRecordingConfiguration
import android.media.MediaRecorder
import android.net.ConnectivityManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.os.SystemClock
import android.view.Display
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import rikka.shizuku.Shizuku

data class KernelLiveProbeResult(
    val available: Boolean = false,
    val micRunning: Boolean = false,
    val cameraRunning: Boolean = false,
    val screenRunning: Boolean = false,
    val matchedPackage: String = "",
    val probedAtElapsedMs: Long = 0L,
)

/** Gemini Live 四维硬件+实名通知+Shizuku内核+FGS流量三级探测快照（退后台、息屏骑车、看网页、开录屏/摄像头时均可精准感知）。 */
data class LiveSignalSnapshot(
    val audioInComm: Boolean = false,
    val micRecording: Boolean = false,
    val virtualDisplayActive: Boolean = false,
    val screenShareText: Boolean = false,
    val uiLiveActive: Boolean = false,
    val voicePlayback: Boolean = false,
    val cameraInUse: Boolean = false,
    val voiceCommMic: Boolean = false,
    val summary: String = "未检测到 Live 活动",
    val geminiNotifActive: Boolean = false,
    val screenCastNotifActive: Boolean = false,
    val cameraNotifActive: Boolean = false,
    val notifListenerEnabled: Boolean = false,
    val recentGeminiAudioContext: Boolean = false,
    val micSourceName: String = "",
    val liveCheckMode: String = CHECK_MODE_ANY,
    val shizukuKernelAvailable: Boolean = false,
    val kernelMicRunning: Boolean = false,
    val kernelCameraRunning: Boolean = false,
    val kernelScreenRunning: Boolean = false,
    val geminiFgsActive: Boolean = false,
    val geminiNetActive: Boolean = false,
    val geminiNetBytesDelta: Long = 0L,
) {
    val screenShareActive: Boolean
        get() = kernelScreenRunning || virtualDisplayActive || screenCastNotifActive || screenShareText

    val cameraLiveActive: Boolean
        get() = kernelCameraRunning ||
            (cameraInUse && (micRecording || voicePlayback || uiLiveActive || geminiNotifActive || geminiFgsActive || recentGeminiAudioContext)) ||
            cameraNotifActive

    /** Shizuku 内核实名已连通且明确返回三项均未 running，同时无语音流/共享屏：判定为通知残留或静音挂机。 */
    private val kernelDeniedActive: Boolean
        get() = shizukuKernelAvailable &&
            !kernelMicRunning &&
            !kernelCameraRunning &&
            !kernelScreenRunning &&
            !voicePlayback &&
            !screenShareActive

    /** 通知/前台服务仍在，但实名内核或本地流量/硬件均无活动：高概率为静音挂机或假在线。 */
    val liveMutedOrIdleSuspect: Boolean
        get() = (geminiNotifActive || geminiFgsActive) &&
            (kernelDeniedActive || (!shizukuKernelAvailable && !micRecording && !voicePlayback && !cameraInUse && !virtualDisplayActive && !geminiNetActive))

    /**
     * 三级降级实名判活（内核态 > FGS+流量实名 > 硬件+通知）：
     * - Shizuku 内核确认 RECORD_AUDIO/CAMERA/PROJECT_MEDIA running -> 直接实名判活
     * - Shizuku 内核连通且明确全未 running + 无语音播放/共享屏 -> 不放过静音挂机通知
     * - 无 Shizuku 时兼容 OriginOS/小米隐藏麦配置：保留 geminiNotifActive 与 FGS+(mic/playback/流量心跳) 兜底，同时暴露 liveMutedOrIdleSuspect 预警
     */
    val voiceLiveActive: Boolean
        get() = kernelMicRunning ||
            (audioInComm && (micRecording || voicePlayback)) ||
            (geminiNotifActive && !kernelDeniedActive) ||
            (geminiFgsActive && (micRecording || voicePlayback || geminiNetActive)) ||
            (voiceCommMic && (voicePlayback || cameraInUse || screenShareActive || uiLiveActive || geminiFgsActive || recentGeminiAudioContext)) ||
            cameraLiveActive ||
            screenShareActive ||
            uiLiveActive

    val probeTier: String
        get() = when {
            shizukuKernelAvailable -> "kernel_shizuku"
            geminiFgsActive || geminiNetActive -> "fgs_traffic"
            else -> "hardware_notif"
        }

    val liveModeKind: String
        get() = when {
            screenShareActive && cameraLiveActive -> "screen_and_camera"
            screenShareActive -> "screen_share"
            cameraLiveActive -> "camera"
            voiceLiveActive -> "voice"
            else -> "none"
        }

    val liveOnline: Boolean
        get() = when (liveCheckMode) {
            CHECK_MODE_SCREEN -> screenShareActive
            CHECK_MODE_CAMERA -> cameraLiveActive
            CHECK_MODE_VISUAL -> screenShareActive || cameraLiveActive
            else -> voiceLiveActive
        }

    /** 语音 Live 虽活着，但未满足当前检查模式对「录屏/共享屏/摄像头」的要求。 */
    val voiceOnlyMissingVisual: Boolean
        get() = voiceLiveActive && !liveOnline

    fun toMap(): Map<String, Any?> = linkedMapOf(
        "liveOnline" to liveOnline,
        "voiceLiveActive" to voiceLiveActive,
        "screenShareActive" to screenShareActive,
        "cameraLiveActive" to cameraLiveActive,
        "liveModeKind" to liveModeKind,
        "liveCheckMode" to liveCheckMode,
        "voiceOnlyMissingVisual" to voiceOnlyMissingVisual,
        "audioInComm" to audioInComm,
        "micRecording" to micRecording,
        "voicePlayback" to voicePlayback,
        "virtualDisplayActive" to virtualDisplayActive,
        "screenShareText" to screenShareText,
        "uiLiveActive" to uiLiveActive,
        "cameraInUse" to cameraInUse,
        "voiceCommMic" to voiceCommMic,
        "geminiNotifActive" to geminiNotifActive,
        "screenCastNotifActive" to screenCastNotifActive,
        "cameraNotifActive" to cameraNotifActive,
        "notifListenerEnabled" to notifListenerEnabled,
        "recentGeminiAudioContext" to recentGeminiAudioContext,
        "micSourceName" to micSourceName,
        "shizukuKernelAvailable" to shizukuKernelAvailable,
        "kernelMicRunning" to kernelMicRunning,
        "kernelCameraRunning" to kernelCameraRunning,
        "kernelScreenRunning" to kernelScreenRunning,
        "geminiFgsActive" to geminiFgsActive,
        "geminiNetActive" to geminiNetActive,
        "geminiNetBytesDelta" to geminiNetBytesDelta,
        "liveMutedOrIdleSuspect" to liveMutedOrIdleSuspect,
        "probeTier" to probeTier,
        "summary" to summary,
    )

    companion object {
        const val CHECK_MODE_ANY = "any_live"
        const val CHECK_MODE_VISUAL = "visual_live"
        const val CHECK_MODE_SCREEN = "screen_share_required"
        const val CHECK_MODE_CAMERA = "camera_required"
    }
}

/**
 * Gemini Live 四维硬件+系统信号探测器（支持毫秒级系统回调 + 探测融合）：
 * 1. AudioManager 实时录音回调（AudioRecordingCallback）+ 通话态 / 语音麦源 / VoIP 语音播放流
 * 2. NotificationShield 实名常驻通知交叉印证（彻底区分 Gemini Live 与其他软件占麦）
 * 3. CameraManager 摄像头不可用回调（零 CAMERA 权限感知 Gemini Live 视频通话）
 * 4. DisplayManager DisplayListener 虚拟投影屏探测（系统收起状态栏胶囊后仍能毫秒感知共享屏）
 * 5. 无障碍真通话文案兜底（严格区分 Gemini 普通文字页底部的 "Live" 入口按钮与真正通话界面）
 */
object LiveSignalMonitor {
    private val GEMINI_PACKAGES = setOf(
        "com.google.android.apps.bard",
        "com.google.android.googlequicksearchbox",
    )

    private val OTHER_COMM_PACKAGES = setOf(
        "com.tencent.mm",
        "com.tencent.mobileqq",
        "com.android.incallui",
        "com.android.dialer",
        "com.google.android.dialer",
        "com.tencent.wemeet.app",
        "com.ss.android.lark",
        "com.alibaba.android.rimet",
    )

    private val DIRECT_LIVE_CALL_MARKERS = listOf(
        "正在聆听",
        "轻触可打断",
        "结束语音",
        "结束 live",
        "结束live",
        "end live",
        "tap to interrupt",
        "正在连接",
    )

    private val LIVE_CALL_CONTROL_MARKERS = listOf(
        "静音",
        "取消静音",
        "挂断",
        "共享屏幕",
        "停止共享",
        "mute",
        "unmute",
        "hang up",
        "video",
        "摄像头",
    )

    private const val GEMINI_CONTEXT_TTL_MS = 30 * 60_000L
    private const val SIGNAL_DEBOUNCE_MS = 2_000L
    private const val SHIZUKU_PROBE_INTERVAL_MS = 15_000L
    private const val FGS_PROBE_INTERVAL_MS = 12_000L
    private const val TRAFFIC_PROBE_INTERVAL_MS = 30_000L
    private const val SNAPSHOT_CACHE_MS = 800L
    private const val TRAFFIC_ACTIVE_MIN_BYTES = 12_000L
    private const val EVENT_FGS_START = 19
    private const val EVENT_FGS_STOP = 20

    private val RUNNING_OP_REGEX = Regex("\\brunning(?:start)?\\b", RegexOption.IGNORE_CASE)
    private val probeExecutor by lazy {
        Executors.newSingleThreadExecutor { r ->
            Thread(r, "LiveSignalKernelProbe").apply { isDaemon = true }
        }
    }

    private val main by lazy { Handler(Looper.getMainLooper()) }
    private val cameraWatched = AtomicBoolean(false)
    private val displayWatched = AtomicBoolean(false)
    private val recordingWatched = AtomicBoolean(false)
    private val shizukuRefreshing = AtomicBoolean(false)
    private val fgsRefreshing = AtomicBoolean(false)
    private val trafficRefreshing = AtomicBoolean(false)
    private val activeBusyCameras = ConcurrentHashMap.newKeySet<String>()

    @Volatile private var lastGeminiContextElapsedMs: Long = 0L
    @Volatile private var lastNotifyElapsedMs: Long = 0L
    @Volatile private var pendingNotifyRunnable: Runnable? = null
    @Volatile private var onSignalChanged: ((Context) -> Unit)? = null
    @Volatile private var cachedKernelProbe = KernelLiveProbeResult()
    @Volatile private var lastShizukuProbeElapsedMs: Long = 0L
    @Volatile private var cachedGeminiFgsActive: Boolean = false
    @Volatile private var lastFgsProbeElapsedMs: Long = 0L
    @Volatile private var lastFgsQueryWallMs: Long = 0L
    @Volatile private var cachedGeminiNetActive: Boolean = false
    @Volatile private var cachedGeminiNetBytesDelta: Long = 0L
    @Volatile private var lastTrafficProbeElapsedMs: Long = 0L
    @Volatile private var lastTrafficTotalBytes: Long = -1L
    @Volatile private var lastProbeElapsedMs: Long = 0L
    @Volatile private var lastProbeKey: String = ""
    @Volatile private var lastProbeSnap: LiveSignalSnapshot? = null

    fun setOnSignalChanged(cb: ((Context) -> Unit)?) {
        onSignalChanged = cb
    }

    fun notifyExternalSignalChanged(context: Context) {
        val cb = onSignalChanged ?: return
        val appCtx = context.applicationContext ?: context
        val now = SystemClock.elapsedRealtime()
        val elapsedSince = now - lastNotifyElapsedMs
        if (elapsedSince >= SIGNAL_DEBOUNCE_MS) {
            lastNotifyElapsedMs = now
            main.post { runCatching { cb(appCtx) } }
            return
        }
        pendingNotifyRunnable?.let { main.removeCallbacks(it) }
        val r = Runnable {
            pendingNotifyRunnable = null
            lastNotifyElapsedMs = SystemClock.elapsedRealtime()
            runCatching { cb(appCtx) }
        }
        pendingNotifyRunnable = r
        main.postDelayed(r, (SIGNAL_DEBOUNCE_MS - elapsedSince).coerceAtLeast(150L))
    }

    private fun ensureWatchers(context: Context) {
        val appCtx = context.applicationContext ?: context
        if (cameraWatched.compareAndSet(false, true)) {
            runCatching {
                val cm = appCtx.getSystemService(Context.CAMERA_SERVICE) as? CameraManager ?: return@runCatching
                cm.registerAvailabilityCallback(
                    object : CameraManager.AvailabilityCallback() {
                        override fun onCameraUnavailable(cameraId: String) {
                            if (activeBusyCameras.add(cameraId)) notifyExternalSignalChanged(appCtx)
                        }

                        override fun onCameraAvailable(cameraId: String) {
                            if (activeBusyCameras.remove(cameraId)) notifyExternalSignalChanged(appCtx)
                        }
                    },
                    main,
                )
            }.onFailure { cameraWatched.set(false) }
        }

        if (displayWatched.compareAndSet(false, true)) {
            runCatching {
                val dm = appCtx.getSystemService(Context.DISPLAY_SERVICE) as? DisplayManager ?: return@runCatching
                dm.registerDisplayListener(
                    object : DisplayManager.DisplayListener {
                        override fun onDisplayAdded(displayId: Int) = notifyExternalSignalChanged(appCtx)
                        override fun onDisplayRemoved(displayId: Int) = notifyExternalSignalChanged(appCtx)
                        override fun onDisplayChanged(displayId: Int) = notifyExternalSignalChanged(appCtx)
                    },
                    main,
                )
            }.onFailure { displayWatched.set(false) }
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && recordingWatched.compareAndSet(false, true)) {
            runCatching {
                val am = appCtx.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return@runCatching
                am.registerAudioRecordingCallback(
                    object : AudioManager.AudioRecordingCallback() {
                        override fun onRecordingConfigChanged(configs: MutableList<AudioRecordingConfiguration>?) {
                            notifyExternalSignalChanged(appCtx)
                        }
                    },
                    main,
                )
            }.onFailure { recordingWatched.set(false) }
        }
    }

    /** 严防把 Gemini 文字页底部的 "Live" 按钮误判为已在通话中。 */
    internal fun isActiveLiveUiText(frontPkgNow: String?, screenText: String?): Boolean {
        if (frontPkgNow == null || frontPkgNow !in GEMINI_PACKAGES) return false
        val raw = screenText?.trim().orEmpty()
        if (raw.isEmpty()) return false
        val low = raw.lowercase()
        if (DIRECT_LIVE_CALL_MARKERS.any { low.contains(it) }) return true
        val hasLiveWord = low.contains("live")
        val hasCallControl = LIVE_CALL_CONTROL_MARKERS.any { low.contains(it) }
        return hasLiveWord && hasCallControl
    }

    private fun normalizeCheckMode(raw: String?): String = when (raw?.trim()?.lowercase()) {
        LiveSignalSnapshot.CHECK_MODE_VISUAL,
        LiveSignalSnapshot.CHECK_MODE_SCREEN,
        LiveSignalSnapshot.CHECK_MODE_CAMERA,
        LiveSignalSnapshot.CHECK_MODE_ANY,
        -> raw.trim().lowercase()
        else -> LiveSignalSnapshot.CHECK_MODE_ANY
    }

    internal fun parseShizukuAppOpsOutput(output: String, probedAtElapsedMs: Long = 0L): KernelLiveProbeResult {
        if (output.isBlank()) return KernelLiveProbeResult(available = true, probedAtElapsedMs = probedAtElapsedMs)
        var currentPkg = ""
        var matchedPkg = ""
        var micRunning = false
        var camRunning = false
        var screenRunning = false
        for (rawLine in output.lineSequence()) {
            val line = rawLine.trim()
            if (line.isEmpty()) continue
            if (line.startsWith("===") && line.endsWith("===")) {
                currentPkg = line.removePrefix("===").removeSuffix("===").trim()
                continue
            }
            if (!RUNNING_OP_REGEX.containsMatchIn(line)) continue
            val upper = line.uppercase()
            var hit = false
            if (upper.contains("RECORD_AUDIO")) {
                micRunning = true
                hit = true
            }
            if (upper.contains("CAMERA")) {
                camRunning = true
                hit = true
            }
            if (upper.contains("PROJECT_MEDIA")) {
                screenRunning = true
                hit = true
            }
            if (hit && matchedPkg.isEmpty() && currentPkg.isNotEmpty()) {
                matchedPkg = currentPkg
            }
        }
        return KernelLiveProbeResult(
            available = true,
            micRunning = micRunning,
            cameraRunning = camRunning,
            screenRunning = screenRunning,
            matchedPackage = matchedPkg,
            probedAtElapsedMs = probedAtElapsedMs,
        )
    }

    internal fun reduceGeminiFgsState(events: List<Pair<String, Int>>, initialActive: Boolean): Boolean {
        var active = initialActive
        for ((pkg, eventType) in events) {
            if (pkg.trim() !in GEMINI_PACKAGES) continue
            when (eventType) {
                EVENT_FGS_START -> active = true
                EVENT_FGS_STOP -> active = false
            }
        }
        return active
    }

    private fun hasUsageStatsAccess(context: Context): Boolean = runCatching {
        val ops = context.getSystemService(Context.APP_OPS_SERVICE) as? AppOpsManager ?: return@runCatching false
        @Suppress("DEPRECATION")
        val mode = ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
        mode == AppOpsManager.MODE_ALLOWED
    }.getOrDefault(false)

    internal fun shouldRunHeavyProbes(
        screenInteractive: Boolean,
        requireLiveNow: Boolean,
        inGeminiPkg: Boolean,
        geminiNotifActive: Boolean,
        recentGeminiAudioContext: Boolean,
    ): Boolean = screenInteractive && (requireLiveNow || inGeminiPkg || geminiNotifActive || recentGeminiAudioContext)

    internal fun shouldProbeTrafficFallback(
        heavyAllowed: Boolean,
        kernelAvailable: Boolean,
        notifListenerEnabled: Boolean,
        geminiFgsActive: Boolean,
    ): Boolean = heavyAllowed && !kernelAvailable && !notifListenerEnabled && geminiFgsActive

    private fun isScreenInteractive(context: Context): Boolean = runCatching {
        (context.getSystemService(Context.POWER_SERVICE) as? android.os.PowerManager)?.isInteractive != false
    }.getOrDefault(true)

    private fun refreshAsyncProbesIfDue(context: Context, heavyAllowed: Boolean) {
        if (!heavyAllowed) return
        val appCtx = context.applicationContext ?: context
        if (FishLiveRelay.isStandaloneInstalled(appCtx)) return
        val nowElapsed = SystemClock.elapsedRealtime()

        if (nowElapsed - lastFgsProbeElapsedMs >= FGS_PROBE_INTERVAL_MS && fgsRefreshing.compareAndSet(false, true)) {
            lastFgsProbeElapsedMs = nowElapsed
            probeExecutor.execute {
                try {
                    probeGeminiFgsActive(appCtx)
                } finally {
                    fgsRefreshing.set(false)
                }
            }
        }

        if (nowElapsed - lastShizukuProbeElapsedMs >= SHIZUKU_PROBE_INTERVAL_MS && shizukuRefreshing.compareAndSet(false, true)) {
            lastShizukuProbeElapsedMs = nowElapsed
            probeExecutor.execute {
                try {
                    val res = runShizukuKernelProbe(SystemClock.elapsedRealtime())
                    val prev = cachedKernelProbe
                    cachedKernelProbe = res
                    if (res.micRunning != prev.micRunning ||
                        res.cameraRunning != prev.cameraRunning ||
                        res.screenRunning != prev.screenRunning ||
                        res.available != prev.available
                    ) {
                        notifyExternalSignalChanged(appCtx)
                    }
                } finally {
                    shizukuRefreshing.set(false)
                }
            }
        }

        val notifEnabled = NotificationShield.isListenerEnabled(appCtx)
        if (shouldProbeTrafficFallback(
                heavyAllowed = heavyAllowed,
                kernelAvailable = cachedKernelProbe.available,
                notifListenerEnabled = notifEnabled,
                geminiFgsActive = cachedGeminiFgsActive,
            ) &&
            nowElapsed - lastTrafficProbeElapsedMs >= TRAFFIC_PROBE_INTERVAL_MS &&
            trafficRefreshing.compareAndSet(false, true)
        ) {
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

    private fun runShizukuKernelProbe(nowElapsed: Long): KernelLiveProbeResult {
        val alive = runCatching { Shizuku.getBinder()?.isBinderAlive == true }.getOrDefault(false)
        val granted = alive && runCatching { Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED }.getOrDefault(false)
        if (!granted) return KernelLiveProbeResult(available = false)
        val script = "for p in com.google.android.apps.bard com.google.android.googlequicksearchbox; do echo \"=== \$p ===\"; cmd appops get \$p RECORD_AUDIO 2>/dev/null; cmd appops get \$p CAMERA 2>/dev/null; cmd appops get \$p PROJECT_MEDIA 2>/dev/null; done"
        return runCatching {
            val method = Shizuku::class.java.getDeclaredMethod(
                "newProcess",
                Array<String>::class.java,
                Array<String>::class.java,
                String::class.java,
            ).apply { isAccessible = true }
            val proc = method.invoke(null, arrayOf("sh", "-c", script), null, null) as? java.lang.Process
                ?: return@runCatching KernelLiveProbeResult(available = false)
            val finished = proc.waitFor(1_200L, TimeUnit.MILLISECONDS)
            if (!finished) {
                runCatching { proc.destroyForcibly() }
                return@runCatching KernelLiveProbeResult(available = false)
            }
            val text = runCatching { proc.inputStream.bufferedReader().use { it.readText() } }.getOrDefault("")
            if (text.isBlank()) KernelLiveProbeResult(available = false)
            else parseShizukuAppOpsOutput(text, nowElapsed)
        }.getOrDefault(KernelLiveProbeResult(available = false))
    }

    private fun probeGeminiFgsActive(context: Context) {
        if (!hasUsageStatsAccess(context)) return
        runCatching {
            val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return
            val nowWall = System.currentTimeMillis()
            val startWall = if (lastFgsQueryWallMs > 0L) (lastFgsQueryWallMs - 2_000L).coerceAtLeast(nowWall - 20 * 60_000L)
            else nowWall - 20 * 60_000L
            val events = usm.queryEvents(startWall, nowWall) ?: return
            val list = ArrayList<Pair<String, Int>>()
            val e = UsageEvents.Event()
            while (events.hasNextEvent()) {
                events.getNextEvent(e)
                if (e.eventType == EVENT_FGS_START || e.eventType == EVENT_FGS_STOP) {
                    val pkg = e.packageName ?: continue
                    list.add(pkg to e.eventType)
                }
            }
            lastFgsQueryWallMs = nowWall
            if (list.isNotEmpty()) {
                val next = reduceGeminiFgsState(list, cachedGeminiFgsActive)
                if (next != cachedGeminiFgsActive) {
                    cachedGeminiFgsActive = next
                    notifyExternalSignalChanged(context)
                }
            }
        }
    }

    @Suppress("DEPRECATION")
    private fun probeGeminiTrafficSync(context: Context) {
        if (!hasUsageStatsAccess(context)) {
            cachedGeminiNetActive = false
            cachedGeminiNetBytesDelta = 0L
            return
        }
        runCatching {
            val nsm = context.getSystemService(Context.NETWORK_STATS_SERVICE) as? NetworkStatsManager ?: return
            val pm = context.packageManager
            val uids = GEMINI_PACKAGES.mapNotNull { pkg ->
                runCatching { pm.getApplicationInfo(pkg, 0).uid }.getOrNull()
            }.distinct()
            if (uids.isEmpty()) return
            val nowWall = System.currentTimeMillis()
            val startWall = nowWall - 90_000L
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
            val delta = if (prev >= 0L && totalBytes >= prev) totalBytes - prev else totalBytes
            cachedGeminiNetBytesDelta = totalBytes
            cachedGeminiNetActive = totalBytes >= TRAFFIC_ACTIVE_MIN_BYTES || delta >= 4_000L
        }.onFailure {
            cachedGeminiNetActive = false
            cachedGeminiNetBytesDelta = 0L
        }
    }

    fun evaluateSignals(
        audioInComm: Boolean,
        micRecording: Boolean,
        virtualDisplayActive: Boolean,
        screenShareText: Boolean,
        uiLiveActive: Boolean,
        voicePlayback: Boolean = false,
        cameraInUse: Boolean = false,
        voiceCommMic: Boolean = false,
        geminiNotifActive: Boolean = false,
        screenCastNotifActive: Boolean = false,
        cameraNotifActive: Boolean = false,
        notifListenerEnabled: Boolean = false,
        recentGeminiAudioContext: Boolean = false,
        micSourceName: String = "",
        liveCheckMode: String = LiveSignalSnapshot.CHECK_MODE_ANY,
        shizukuKernelAvailable: Boolean = false,
        kernelMicRunning: Boolean = false,
        kernelCameraRunning: Boolean = false,
        kernelScreenRunning: Boolean = false,
        geminiFgsActive: Boolean = false,
        geminiNetActive: Boolean = false,
        geminiNetBytesDelta: Long = 0L,
    ): LiveSignalSnapshot {
        val snap = LiveSignalSnapshot(
            audioInComm = audioInComm,
            micRecording = micRecording,
            virtualDisplayActive = virtualDisplayActive,
            screenShareText = screenShareText,
            uiLiveActive = uiLiveActive,
            voicePlayback = voicePlayback,
            cameraInUse = cameraInUse,
            voiceCommMic = voiceCommMic,
            geminiNotifActive = geminiNotifActive,
            screenCastNotifActive = screenCastNotifActive,
            cameraNotifActive = cameraNotifActive,
            notifListenerEnabled = notifListenerEnabled,
            recentGeminiAudioContext = recentGeminiAudioContext,
            micSourceName = micSourceName,
            liveCheckMode = normalizeCheckMode(liveCheckMode),
            shizukuKernelAvailable = shizukuKernelAvailable,
            kernelMicRunning = kernelMicRunning,
            kernelCameraRunning = kernelCameraRunning,
            kernelScreenRunning = kernelScreenRunning,
            geminiFgsActive = geminiFgsActive,
            geminiNetActive = geminiNetActive,
            geminiNetBytesDelta = geminiNetBytesDelta,
        )
        val parts = ArrayList<String>(14)
        if (kernelMicRunning) parts.add("Shizuku内核实名占麦")
        if (kernelCameraRunning) parts.add("Shizuku内核实名摄像头")
        if (kernelScreenRunning) parts.add("Shizuku内核实名录屏")
        if (geminiFgsActive) parts.add("Gemini实名前台服务")
        if (geminiNetActive) parts.add("Live流量心跳活跃")
        if (geminiNotifActive) parts.add("Gemini 实名通话通知")
        if (screenCastNotifActive) parts.add("录屏/共享通知")
        if (cameraNotifActive) parts.add("视频通话通知")
        if (audioInComm) parts.add("音频通话态占用")
        if (micRecording) parts.add(if (micSourceName.isNotBlank()) "麦克风($micSourceName)" else "麦克风采集激活")
        if (voiceCommMic) parts.add("语音通话麦活跃")
        if (voicePlayback) parts.add("VoIP/助手语音流在线")
        if (cameraInUse) parts.add("摄像头共享占用")
        if (virtualDisplayActive) parts.add("虚拟共享副屏在线")
        if (screenShareText) parts.add("屏幕共享文案在线")
        if (uiLiveActive) parts.add("Gemini Live 界面活跃")
        if (snap.liveMutedOrIdleSuspect) parts.add("疑似静音/挂机")
        val summary = if (parts.isEmpty()) "未检测到 Live 活动" else parts.joinToString(" · ")
        return snap.copy(summary = summary)
    }

    private fun audioSourceLabel(src: Int): String = when (src) {
        MediaRecorder.AudioSource.VOICE_COMMUNICATION -> "VOICE_COMM"
        MediaRecorder.AudioSource.VOICE_RECOGNITION -> "VOICE_RECOG"
        MediaRecorder.AudioSource.MIC -> "MIC"
        MediaRecorder.AudioSource.UNPROCESSED -> "UNPROCESSED"
        else -> "SRC_$src"
    }

    fun probe(
        context: Context,
        frontPkgNow: String?,
        screenText: String?,
        liveCheckMode: String = LiveSignalSnapshot.CHECK_MODE_ANY,
        requireLiveNow: Boolean = false,
    ): LiveSignalSnapshot {
        ensureWatchers(context)
        val nowElapsed = SystemClock.elapsedRealtime()
        val frontNorm = frontPkgNow?.trim().orEmpty()
        val normMode = normalizeCheckMode(liveCheckMode)
        val cacheKey = "$frontNorm:$normMode:${if (screenText.isNullOrBlank()) 0 else 1}"
        if (lastProbeSnap != null && lastProbeKey == cacheKey && (nowElapsed - lastProbeElapsedMs) in 0L until SNAPSHOT_CACHE_MS) {
            return lastProbeSnap!!
        }

        val notifState = NotificationShield.currentLiveNotifState()
        val inGeminiPkg = frontNorm in GEMINI_PACKAGES
        if (inGeminiPkg || notifState.geminiLiveNotif) {
            lastGeminiContextElapsedMs = nowElapsed
        }
        val inOtherComm = frontNorm in OTHER_COMM_PACKAGES
        val recentGeminiAudioContextPre = !inOtherComm &&
            lastGeminiContextElapsedMs > 0L &&
            (nowElapsed - lastGeminiContextElapsedMs) <= GEMINI_CONTEXT_TTL_MS
        val heavyAllowed = shouldRunHeavyProbes(
            screenInteractive = isScreenInteractive(context),
            requireLiveNow = requireLiveNow,
            inGeminiPkg = inGeminiPkg,
            geminiNotifActive = notifState.geminiLiveNotif,
            recentGeminiAudioContext = recentGeminiAudioContextPre,
        )
        refreshAsyncProbesIfDue(context, heavyAllowed)

        val kernel = cachedKernelProbe
        val fgsActive = cachedGeminiFgsActive
        val netActive = cachedGeminiNetActive
        val netBytes = cachedGeminiNetBytesDelta
        val notifEnabled = NotificationShield.isListenerEnabled(context)
        val shareText = LiveKeeperPolicy.isScreenShareText(screenText)
        val uiLive = isActiveLiveUiText(frontPkgNow, screenText)

        if (uiLive) {
            lastGeminiContextElapsedMs = nowElapsed
        }
        val recentGeminiAudioContext = !inOtherComm &&
            lastGeminiContextElapsedMs > 0L &&
            (nowElapsed - lastGeminiContextElapsedMs) <= GEMINI_CONTEXT_TTL_MS

        val am = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        val audioInComm = runCatching {
            am != null && (am.mode == AudioManager.MODE_IN_COMMUNICATION || am.mode == AudioManager.MODE_IN_CALL)
        }.getOrDefault(false)

        val recordings = runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && am != null) {
                am.activeRecordingConfigurations
            } else {
                emptyList()
            }
        }.getOrDefault(emptyList())
        val micRecording = recordings.isNotEmpty()
        val geminiConfirmedNow = notifState.geminiLiveNotif || frontNorm in GEMINI_PACKAGES || uiLive
        val voiceCommMic = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            recordings.any { cfg ->
                val src = cfg.clientAudioSource
                src == MediaRecorder.AudioSource.VOICE_COMMUNICATION ||
                    src == MediaRecorder.AudioSource.VOICE_RECOGNITION ||
                    (geminiConfirmedNow && (src == MediaRecorder.AudioSource.MIC || src == MediaRecorder.AudioSource.UNPROCESSED))
            }
        } else {
            false
        }
        val micSourceName = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && recordings.isNotEmpty()) {
            audioSourceLabel(recordings.first().clientAudioSource)
        } else {
            ""
        }

        val voicePlayback = runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && am != null) {
                am.activePlaybackConfigurations.any { cfg ->
                    val usage = cfg.audioAttributes.usage
                    usage == AudioAttributes.USAGE_VOICE_COMMUNICATION ||
                        usage == AudioAttributes.USAGE_ASSISTANT
                }
            } else {
                false
            }
        }.getOrDefault(false)

        val cameraInUse = activeBusyCameras.isNotEmpty()

        val virtualDisplayActive = runCatching {
            val dm = context.getSystemService(Context.DISPLAY_SERVICE) as? DisplayManager ?: return@runCatching false
            dm.displays.any { d ->
                if (d.displayId == Display.DEFAULT_DISPLAY) return@any false
                if (d.state == Display.STATE_OFF) return@any false
                val n = d.name.orEmpty().lowercase()
                n.contains("screen") || n.contains("projection") || n.contains("cast") ||
                    n.contains("gemini") || n.contains("media_projection") ||
                    (d.flags and Display.FLAG_PRESENTATION) != 0
            }
        }.getOrDefault(false)

        return evaluateSignals(
            audioInComm = audioInComm,
            micRecording = micRecording,
            virtualDisplayActive = virtualDisplayActive,
            screenShareText = shareText,
            uiLiveActive = uiLive,
            voicePlayback = voicePlayback,
            cameraInUse = cameraInUse,
            voiceCommMic = voiceCommMic,
            geminiNotifActive = notifState.geminiLiveNotif,
            screenCastNotifActive = notifState.screenCastNotif,
            cameraNotifActive = notifState.cameraNotif,
            notifListenerEnabled = notifEnabled,
            recentGeminiAudioContext = recentGeminiAudioContext,
            micSourceName = micSourceName,
            liveCheckMode = liveCheckMode,
            shizukuKernelAvailable = kernel.available,
            kernelMicRunning = kernel.micRunning,
            kernelCameraRunning = kernel.cameraRunning,
            kernelScreenRunning = kernel.screenRunning,
            geminiFgsActive = fgsActive,
            geminiNetActive = netActive,
            geminiNetBytesDelta = netBytes,
        ).also { snap ->
            lastProbeElapsedMs = nowElapsed
            lastProbeKey = cacheKey
            lastProbeSnap = snap
        }
    }
}

data class LiveQuotaSnapshot(
    val textQuotaFromLive: Boolean = false,
    val ratio: Int = 3,
    val earnedLiveSecToday: Int = 0,
    val spentTextSecToday: Int = 0,
    val remainingTextSec: Int = 0,
) {
    val earnedLiveMinToday: Int get() = earnedLiveSecToday / 60
    val remainingTextMin: Int get() = remainingTextSec / 60
}

enum class LiveHardBlockAction {
    NONE,
    BLOCK_TO_LIVE,
    BLOCK_GEMINI_TEXT_TO_LIVE,
}

/** 纯 JVM 可测：常态 Gemini Live 强控硬拦截裁决策略（闭掉「从未连麦不抓」「允许 App 逃逸」「文字页仅轻提示」三处漏洞）。 */
object LiveHardBlockPolicy {
    fun decide(
        requireLive: Boolean,
        liveOnline: Boolean,
        inTextGrace: Boolean,
        inConnectingWindow: Boolean,
        emergencyOrDisarmed: Boolean,
        inQuietOrNight: Boolean,
        isAlwaysSafePkg: Boolean,
        isGeminiPkg: Boolean,
        inDropGraceAfterActive: Boolean,
    ): LiveHardBlockAction {
        if (!requireLive || liveOnline || inTextGrace || inConnectingWindow || emergencyOrDisarmed || inQuietOrNight) {
            return LiveHardBlockAction.NONE
        }
        if (isAlwaysSafePkg) return LiveHardBlockAction.NONE
        if (inDropGraceAfterActive) return LiveHardBlockAction.NONE
        return if (isGeminiPkg) {
            LiveHardBlockAction.BLOCK_GEMINI_TEXT_TO_LIVE
        } else {
            LiveHardBlockAction.BLOCK_TO_LIVE
        }
    }
}
