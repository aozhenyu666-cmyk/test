package io.github.ccch1mneyyy.dsh_app.fish.live.service

import android.app.Notification
import android.content.Context
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import io.github.ccch1mneyyy.dsh_app.fish.live.core.GeminiNodeMatcher
import io.github.ccch1mneyyy.dsh_app.fish.live.data.FishLiveStore
import java.util.concurrent.atomic.AtomicBoolean

/**
 * 极轻通知感知服务：只跟踪 Gemini Live 实名通话通知、屏幕共享通知与摄像头通知，不拦截/不删除任何其他 App 通知。
 */
class LiveNotifListenerService : NotificationListenerService() {

    override fun onListenerConnected() {
        connected.set(true)
        reviveKeeperIfNeeded()
        rescan()
    }

    override fun onListenerDisconnected() {
        connected.set(false)
        state = NotifLiveState()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        reviveKeeperIfNeeded()
        rescan()
    }

    private fun reviveKeeperIfNeeded() {
        val now = System.currentTimeMillis()
        if (LiveKeeperService.isRunning || now - lastReviveWallMs < 60_000L) return
        lastReviveWallMs = now
        val app = applicationContext ?: this
        FishLiveStore.init(app)
        if (FishLiveStore.config(app).keeperEnabled) {
            LiveKeeperService.ensureRunning(app)
            KeepAliveWatchdog.schedule(app)
        }
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification?) {
        rescan()
    }

    private fun rescan() {
        connected.set(true)
        val active = runCatching { activeNotifications }.getOrNull().orEmpty()
        var geminiCall = false
        var screenCast = false
        var camera = false
        for (sbn in active) {
            val pkg = sbn.packageName?.trim().orEmpty()
            val notif = sbn.notification ?: continue
            val ongoing = sbn.isOngoing ||
                (notif.flags and Notification.FLAG_ONGOING_EVENT) != 0 ||
                (notif.flags and Notification.FLAG_FOREGROUND_SERVICE) != 0
            if (!ongoing && notif.category != Notification.CATEGORY_CALL) continue
            val extras = notif.extras
            val title = extras?.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
            val text = extras?.getCharSequence(Notification.EXTRA_TEXT)?.toString().orEmpty()
            val actions = notif.actions?.mapNotNull { it.title?.toString() }.orEmpty().joinToString(" ")
            val combined = "$title $text $actions".lowercase()

            if (pkg in GeminiNodeMatcher.GEMINI_PACKAGES && LIVE_MARKERS.any { combined.contains(it) }) {
                val isEndedSummary = ENDED_NOTIF_MARKERS.any { combined.contains(it) } &&
                    !listOf("正在聆听", "hang up", "挂断", "end live", "结束 live", "结束live", "轻触可打断").any { combined.contains(it) }
                if (!isEndedSummary) {
                    geminiCall = true
                    if (CAMERA_MARKERS.any { combined.contains(it) }) camera = true
                }
            }
            if (pkg in CAST_PACKAGES && CAST_MARKERS.any { combined.contains(it) }) {
                screenCast = true
            }
        }
        val next = NotifLiveState(geminiCall, screenCast, camera)
        if (next != state) {
            state = next
            LiveSignalEngine.notifySignalChanged(applicationContext)
        }
    }

    data class NotifLiveState(
        val geminiLiveNotif: Boolean = false,
        val screenCastNotif: Boolean = false,
        val cameraNotif: Boolean = false,
    )

    companion object {
        private val connected = AtomicBoolean(false)
        @Volatile var state = NotifLiveState()
            private set
        @Volatile private var lastReviveWallMs: Long = 0L

        private val CAST_PACKAGES = GeminiNodeMatcher.GEMINI_PACKAGES + setOf(
            "android",
            "com.android.systemui",
            "com.vivo.screenrecorder",
            "com.miui.screenrecorder",
            "com.oplus.screenrecorder",
            "com.coloros.screenrecorder",
        )
        private val LIVE_MARKERS = listOf(
            "live", "正在聆听", "实时", "挂断", "结束语音", "结束 live", "结束live",
            "静音", "取消静音", "mute", "unmute", "hang up", "end live", "共享屏幕", "摄像头", "视频",
        )
        private val ENDED_NOTIF_MARKERS = listOf("已结束", "通话结束", "session ended", "live ended", "ended", "missed")
        private val CAST_MARKERS = listOf(
            "共享屏幕", "正在共享", "屏幕共享", "正在投屏", "投屏中", "正在录制屏幕", "录屏中",
            "casting", "screen sharing", "sharing your screen", "recording screen", "stop sharing", "停止共享", "停止投屏",
        )
        private val CAMERA_MARKERS = listOf("摄像头", "视频", "camera", "video")

        fun isEnabled(context: Context): Boolean {
            if (connected.get()) return true
            return runCatching {
                val s = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners").orEmpty()
                s.contains(context.packageName)
            }.getOrDefault(false)
        }
    }
}
