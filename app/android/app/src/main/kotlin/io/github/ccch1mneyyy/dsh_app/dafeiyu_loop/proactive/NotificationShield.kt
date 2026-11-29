package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.proactive

import android.app.Notification
import android.content.Context
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log
import java.util.concurrent.atomic.AtomicBoolean

/**
 * 通知防波堤：忙时 / 任务模式里（插件 /plan 回的 shield.until），非白名单的通知一弹出来就从通知栏拿掉，
 * 只把"哪个 App、标题、是不是群聊"报给插件攒着（不传正文），任务结束时鲸澜 / 鱼丸一次性简报。
 * 同时 24 小时实名跟踪 Gemini Live 常驻通话通知与系统屏幕共享/录屏通知（不受防波堤开关限制）。
 *
 * 放行：电话、短信、闹钟、日历、系统、DSH 自己、常驻 / 前台服务通知；微信 / QQ 的私聊（可能是急事），只拦群聊。
 * 用户要在系统设置"通知使用权"里打开它；没打开就什么都不做。
 */
class NotificationShield : NotificationListenerService() {

    override fun onListenerConnected() {
        listenerConnected.set(true)
        rescanLiveNotifications()
    }

    override fun onListenerDisconnected() {
        listenerConnected.set(false)
        liveNotifState = LiveNotifState()
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification?) {
        rescanLiveNotifications()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        rescanLiveNotifications()
        val n = sbn ?: return
        if (!ProactiveRuntime.shieldActive()) return
        val pkg = n.packageName ?: return
        if (pkg in ALLOW || ALLOW_PREFIX.any { pkg.startsWith(it) } || pkg == packageName) return
        val notification = n.notification ?: return
        if (n.isOngoing || (notification.flags and Notification.FLAG_FOREGROUND_SERVICE) != 0) return
        val category = notification.category
        if (category == Notification.CATEGORY_CALL || category == Notification.CATEGORY_ALARM ||
            category == Notification.CATEGORY_REMINDER || category == Notification.CATEGORY_EVENT
        ) return
        val extras = notification.extras
        val title = extras?.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val text = extras?.getCharSequence(Notification.EXTRA_TEXT)?.toString().orEmpty()
        val chat = pkg in CHAT_APPS
        // 群聊的正文通常是"某人: 内容"或带"[N条]"；私聊没有发言人前缀。
        val group = chat && (GROUP_TEXT.containsMatchIn(text) || text.startsWith("["))
        if (chat && !group) return
        runCatching { cancelNotification(n.key) }.onFailure { Log.w(TAG, "cancel", it) }
        val label = runCatching { packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg, 0)).toString() }.getOrDefault(pkg)
        ProactiveRuntime.onNotificationSwallowed(pkg, label, title.take(40), group)
    }

    private fun rescanLiveNotifications() {
        listenerConnected.set(true)
        val active = runCatching { activeNotifications }.getOrNull().orEmpty()
        val entries = active.mapNotNull { sbn ->
            val pkg = sbn.packageName?.takeIf { it.isNotBlank() } ?: return@mapNotNull null
            val notif = sbn.notification ?: return@mapNotNull null
            val ongoing = sbn.isOngoing ||
                (notif.flags and Notification.FLAG_ONGOING_EVENT) != 0 ||
                (notif.flags and Notification.FLAG_FOREGROUND_SERVICE) != 0
            val extras = notif.extras
            val title = extras?.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
            val text = extras?.getCharSequence(Notification.EXTRA_TEXT)?.toString().orEmpty()
            val actions = notif.actions?.mapNotNull { it.title?.toString()?.takeIf { s -> s.isNotBlank() } }.orEmpty()
            ActiveNotifEntry(
                packageName = pkg,
                isOngoingOrForeground = ongoing,
                category = notif.category,
                title = title,
                text = text,
                actionLabels = actions,
            )
        }
        val next = classifyLiveNotifications(entries)
        val prev = liveNotifState
        liveNotifState = next
        if (next != prev) {
            runCatching { LiveSignalMonitor.notifyExternalSignalChanged(applicationContext) }
        }
    }

    data class ActiveNotifEntry(
        val packageName: String,
        val isOngoingOrForeground: Boolean,
        val category: String? = null,
        val title: String = "",
        val text: String = "",
        val actionLabels: List<String> = emptyList(),
    )

    data class LiveNotifState(
        val geminiLiveNotif: Boolean = false,
        val screenCastNotif: Boolean = false,
        val cameraNotif: Boolean = false,
        val summary: String = "",
    )

    companion object {
        private const val TAG = "DshShield"
        private val GROUP_TEXT = Regex("^[^:：\\n]{1,24}[:：]")
        private val CHAT_APPS = setOf("com.tencent.mm", "com.tencent.mobileqq", "com.tencent.tim")
        private val GEMINI_PACKAGES = setOf(
            "com.google.android.apps.bard",
            "com.google.android.googlequicksearchbox",
        )
        private val SCREEN_CAST_PACKAGES = GEMINI_PACKAGES + setOf(
            "android",
            "com.android.systemui",
            "com.vivo.screenrecorder",
            "com.miui.screenrecorder",
            "com.oplus.screenrecorder",
            "com.coloros.screenrecorder",
        )
        private val LIVE_NOTIF_MARKERS = listOf(
            "live",
            "正在聆听",
            "实时",
            "挂断",
            "结束语音",
            "结束 live",
            "结束live",
            "静音",
            "取消静音",
            "mute",
            "unmute",
            "hang up",
            "end live",
            "共享屏幕",
            "摄像头",
            "视频",
        )
        private val SCREEN_CAST_MARKERS = listOf(
            "共享屏幕",
            "正在共享",
            "屏幕共享",
            "正在投屏",
            "投屏中",
            "正在录制屏幕",
            "录屏中",
            "casting",
            "screen sharing",
            "sharing your screen",
            "recording screen",
            "stop sharing",
            "停止共享",
            "停止投屏",
        )
        private val CAMERA_NOTIF_MARKERS = listOf("摄像头", "视频", "camera", "video")
        private val listenerConnected = AtomicBoolean(false)
        @Volatile private var liveNotifState = LiveNotifState()

        fun currentLiveNotifState(): LiveNotifState = liveNotifState

        fun isListenerEnabled(context: Context): Boolean {
            if (listenerConnected.get()) return true
            return runCatching {
                val enabled = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners").orEmpty()
                enabled.contains(context.packageName)
            }.getOrDefault(false)
        }

        fun classifyLiveNotifications(entries: List<ActiveNotifEntry>): LiveNotifState {
            var geminiLive = false
            var screenCast = false
            var camera = false
            for (e in entries) {
                val pkg = e.packageName.trim()
                val combined = buildString {
                    append(e.title)
                    append(' ')
                    append(e.text)
                    if (e.actionLabels.isNotEmpty()) {
                        append(' ')
                        append(e.actionLabels.joinToString(" "))
                    }
                }.lowercase()
                val isGeminiCall = pkg in GEMINI_PACKAGES &&
                    (e.isOngoingOrForeground || e.category == Notification.CATEGORY_CALL) &&
                    LIVE_NOTIF_MARKERS.any { combined.contains(it) }
                if (isGeminiCall) {
                    geminiLive = true
                    if (CAMERA_NOTIF_MARKERS.any { combined.contains(it) }) {
                        camera = true
                    }
                }
                if (e.isOngoingOrForeground && pkg in SCREEN_CAST_PACKAGES &&
                    SCREEN_CAST_MARKERS.any { combined.contains(it) }
                ) {
                    screenCast = true
                }
            }
            val parts = ArrayList<String>(3)
            if (geminiLive) parts.add("Gemini 实名通话通知")
            if (screenCast) parts.add("屏幕共享/录屏通知")
            if (camera) parts.add("视频摄像头通知")
            return LiveNotifState(
                geminiLiveNotif = geminiLive,
                screenCastNotif = screenCast,
                cameraNotif = camera,
                summary = parts.joinToString(" · "),
            )
        }

        private val ALLOW = setOf(
            "android", "com.android.systemui", "com.android.dialer", "com.google.android.dialer", "com.android.phone",
            "com.android.server.telecom", "com.android.mms", "com.google.android.apps.messaging", "com.android.deskclock",
            "com.google.android.deskclock", "com.android.calendar", "com.android.calendar", "com.android.incallui",
        )
        /** 各家厂商的电话 / 短信 / 时钟 / 日历。 */
        private val ALLOW_PREFIX = listOf("com.miui.", "com.huawei.contacts", "com.huawei.message", "com.oplus.", "com.coloros.", "com.vivo.", "com.samsung.android.dialer", "com.samsung.android.messaging", "io.github.ccch1mneyyy.dsh_app")
    }
}
