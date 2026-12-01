package io.github.ccch1mneyyy.dsh_app.fish.live.service

import android.content.Context
import android.hardware.camera2.CameraManager
import android.hardware.display.DisplayManager
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.media.AudioRecordingConfiguration
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.view.Display
import io.github.ccch1mneyyy.dsh_app.fish.live.a11y.LiveA11yService
import io.github.ccch1mneyyy.dsh_app.fish.live.core.GeminiNodeMatcher
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveSignalsSnapshot
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean

/**
 * 极轻原生四维硬件/系统信号引擎（零 Shizuku shell 派生、零轮询重负载）。
 * 同时检测“仅剩挂机通知但长时间无音频/共享活动”的静音假在线嫌疑。
 */
object LiveSignalEngine {
    private val main = Handler(Looper.getMainLooper())
    private val watchersRegistered = AtomicBoolean(false)
    private val busyCameras = ConcurrentHashMap.newKeySet<String>()
    @Volatile private var listener: (() -> Unit)? = null
    @Volatile private var lastActiveMediaElapsedMs: Long = 0L
    @Volatile private var notifOnlySinceElapsedMs: Long = 0L

    private val SCREEN_SHARE_TEXT_MARKERS = listOf("正在共享屏幕", "停止共享", "sharing your screen", "stop sharing")

    fun setOnSignalChanged(cb: (() -> Unit)?) {
        listener = cb
    }

    fun notifySignalChanged(context: Context) {
        val cb = listener ?: return
        main.post { runCatching { cb() } }
    }

    fun ensureWatchers(context: Context) {
        if (!watchersRegistered.compareAndSet(false, true)) return
        val appCtx = context.applicationContext ?: context
        runCatching {
            val cm = appCtx.getSystemService(Context.CAMERA_SERVICE) as? CameraManager
            cm?.registerAvailabilityCallback(
                object : CameraManager.AvailabilityCallback() {
                    override fun onCameraUnavailable(cameraId: String) {
                        if (busyCameras.add(cameraId)) notifySignalChanged(appCtx)
                    }

                    override fun onCameraAvailable(cameraId: String) {
                        if (busyCameras.remove(cameraId)) notifySignalChanged(appCtx)
                    }
                },
                main,
            )
        }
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
    }

    private abstract class AudioRecordingConfigurationCallbackAdapter : AudioManager.AudioRecordingCallback()

    fun probe(context: Context, mutedPauseSec: Int = 60): LiveSignalsSnapshot {
        ensureWatchers(context)
        val appCtx = context.applicationContext ?: context
        val frontPkg = LiveA11yService.latestFrontPackage.orEmpty()
        val screenText = LiveA11yService.latestGeminiScreenText
        val inGemini = GeminiNodeMatcher.isGeminiPackage(frontPkg)
        val uiLive = GeminiNodeMatcher.isActiveLiveUiText(frontPkg, screenText)
        val shareText = inGemini && !screenText.isNullOrBlank() &&
            SCREEN_SHARE_TEXT_MARKERS.any { screenText.lowercase().contains(it) }

        val am = appCtx.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        val audioInComm = runCatching {
            am != null && (am.mode == AudioManager.MODE_IN_COMMUNICATION || am.mode == AudioManager.MODE_IN_CALL)
        }.getOrDefault(false)
        val micRecording = runCatching {
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && am != null && am.activeRecordingConfigurations.isNotEmpty()
        }.getOrDefault(false)
        val voicePlayback = runCatching {
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && am != null &&
                am.activePlaybackConfigurations.any { cfg ->
                    val u = cfg.audioAttributes.usage
                    u == AudioAttributes.USAGE_VOICE_COMMUNICATION || u == AudioAttributes.USAGE_ASSISTANT
                }
        }.getOrDefault(false)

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
                    (d.flags and Display.FLAG_PRESENTATION) != 0
            }
        }.getOrDefault(false)

        val screenOn = runCatching {
            (appCtx.getSystemService(Context.POWER_SERVICE) as? PowerManager)?.isInteractive != false
        }.getOrDefault(true)

        val notif = LiveNotifListenerService.state
        val cameraBusy = busyCameras.isNotEmpty()
        val hasRealHardwareActivity = micRecording || voicePlayback || audioInComm || cameraBusy || virtualDisplay || shareText

        val nowElapsed = SystemClock.elapsedRealtime()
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
            micRecording = micRecording,
            voicePlayback = voicePlayback,
            audioInComm = audioInComm,
            cameraInUse = cameraBusy,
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
        )
    }
}
