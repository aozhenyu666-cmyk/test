package io.github.ccch1mneyyy.dsh_app.fish.live.a11y

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.os.Handler
import android.os.Looper
import android.widget.Toast
import io.github.ccch1mneyyy.dsh_app.fish.live.R
import io.github.ccch1mneyyy.dsh_app.fish.live.core.GeminiNodeMatcher
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveCheckMode
import io.github.ccch1mneyyy.dsh_app.fish.live.data.FishLiveStore
import io.github.ccch1mneyyy.dsh_app.fish.live.service.LiveKeeperService
import io.github.ccch1mneyyy.dsh_app.fish.live.service.ProxyGate

object GeminiLauncher {
    private const val CHANNEL_ID = "fish-live-launch"
    private const val NOTIF_ID = 7601
    private val main = Handler(Looper.getMainLooper())

    fun launch(
        context: Context,
        directLive: Boolean? = null,
        explicitBrief: String? = null,
        skipClipboardAndBrief: Boolean = false,
        onDone: ((ok: Boolean, reason: String) -> Unit)? = null,
    ) {
        val app = context.applicationContext ?: context
        val runnable = Runnable { launchOnMain(app, directLive, explicitBrief, skipClipboardAndBrief, onDone) }
        if (Looper.myLooper() == Looper.getMainLooper()) runnable.run() else main.post(runnable)
    }

    private fun launchOnMain(
        app: Context,
        directLiveArg: Boolean?,
        explicitBrief: String?,
        skipClipboardAndBrief: Boolean,
        onDone: ((Boolean, String) -> Unit)?,
    ) {
        FishLiveStore.init(app)
        val cfg = FishLiveStore.config(app)
        val useDirect = if (skipClipboardAndBrief) true else (directLiveArg ?: (cfg.defaultLaunchMode == "direct_live"))
        val brief = if (skipClipboardAndBrief) "" else (explicitBrief?.takeIf { it.isNotBlank() } ?: FishLiveStore.buildCurrentBrief(app).first)

        // 1. 提前写剪贴板（静默秒续时不覆盖用户剪贴板）
        if (!skipClipboardAndBrief) {
            copyToClipboard(app, brief)
        }

        // 2. 静默释放自身语音焦点，避免和 Gemini Live 抢麦
        LiveKeeperService.silenceTtsAndReleaseFocus(app)
        runCatching {
            val am = app.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
            @Suppress("DEPRECATION")
            am?.abandonAudioFocus(null)
        }

        // 3. 切走之前立刻开启连接保护窗，彻底杜绝自锁打架
        FishLiveStore.armConnectingWindow(cfg.connectingWindowSec)
        FishLiveStore.lastAutoPullWallMs = System.currentTimeMillis()

        ProxyGate.ensureProxyThen(app) {
            val opened = startGeminiActivityNoReset(app)
            if (!opened) {
                FishLiveStore.clearConnectingWindow()
                runCatching { Toast.makeText(app, "未检测到官方 Gemini App，简报已复制到剪贴板", Toast.LENGTH_LONG).show() }
                onDone?.invoke(false, "gemini_not_installed")
                return@ensureProxyThen
            }

            val reqShare = cfg.checkMode == LiveCheckMode.SCREEN_SHARE_REQUIRED || cfg.checkMode == LiveCheckMode.VISUAL_LIVE
            val reqCam = cfg.checkMode == LiveCheckMode.CAMERA_REQUIRED
            if (LiveA11yService.isConnected(app) && LiveA11yService.instance != null) {
                GeminiLiveAutomator.run(
                    app = app,
                    brief = brief,
                    directLive = useDirect,
                    requestScreenShare = reqShare,
                    requestCamera = reqCam,
                ) { ok, reason ->
                    if (!ok) {
                        FishLiveStore.clearConnectingWindow()
                    }
                    onDone?.invoke(ok, reason)
                }
            } else {
                runCatching { Toast.makeText(app, "已打开 Gemini（简报在剪贴板），开启无障碍可全自动切 Live", Toast.LENGTH_LONG).show() }
                onDone?.invoke(true, "opened_manual_a11y_off")
            }
        }
    }

    fun openGeminiTextOnly(
        context: Context,
        durationSec: Int,
        onDone: ((ok: Boolean) -> Unit)? = null,
    ) {
        val runNow = Runnable {
            val app = context.applicationContext ?: context
            FishLiveStore.init(app)
            GeminiLiveAutomator.cancel()
            FishLiveStore.clearConnectingWindow()
            val safeDur = durationSec.coerceIn(30, 1800)
            val now = System.currentTimeMillis()
            FishLiveStore.geminiTextFreeUntilWallMs = now + safeDur * 1000L
            FishLiveStore.geminiTextEnteredWallMs = now
            FishLiveStore.geminiTextLaunchGraceUntilWallMs = now + 15_000L
            FishLiveStore.lastAutoPullWallMs = 0L
            FishLiveStore.nonSafeEscapeEnteredWallMs = 0L

            if (ProxyGate.isVpnUp(app)) {
                val opened = startGeminiOnlyFromContext(context, app)
                if (!opened) {
                    runCatching { Toast.makeText(app, "未检测到 Gemini App，请手动切回", Toast.LENGTH_SHORT).show() }
                }
                onDone?.invoke(opened)
            } else {
                ProxyGate.ensureProxyThen(app) {
                    val readyNow = System.currentTimeMillis()
                    FishLiveStore.geminiTextFreeUntilWallMs = readyNow + safeDur * 1000L
                    FishLiveStore.geminiTextEnteredWallMs = readyNow
                    FishLiveStore.geminiTextLaunchGraceUntilWallMs = readyNow + 15_000L
                    FishLiveStore.lastAutoPullWallMs = 0L
                    FishLiveStore.nonSafeEscapeEnteredWallMs = 0L
                    val opened = startGeminiActivityNoReset(app)
                    onDone?.invoke(opened)
                }
            }
        }
        if (Looper.myLooper() == Looper.getMainLooper()) runNow.run() else main.post(runNow)
    }

    private fun startGeminiOnlyFromContext(context: Context, app: Context): Boolean {
        val pm = app.packageManager
        val intents = GeminiNodeMatcher.GEMINI_PACKAGES.mapNotNull { pkg ->
            runCatching { pm.getLaunchIntentForPackage(pkg) }.getOrNull()?.apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
        }
        if (intents.isEmpty()) return false
        if (context is android.app.Activity) {
            for (intent in intents) {
                if (runCatching { context.startActivity(intent); true }.getOrDefault(false)) return true
            }
        }
        val a11y = LiveA11yService.instance
        if (a11y != null) {
            for (intent in intents) {
                if (a11y.launchIntent(intent)) return true
            }
        }
        for (intent in intents) {
            if (runCatching { app.startActivity(intent); true }.getOrDefault(false)) return true
        }
        return postFullScreenFallback(app, intents.first())
    }

    /** 严禁使用 FLAG_ACTIVITY_CLEAR_TOP，防止把正在挂起或运行中的 Gemini Live 栈重置回文字首页。 */
    private fun startGeminiActivityNoReset(app: Context): Boolean {
        val pm = app.packageManager
        val intents = GeminiNodeMatcher.GEMINI_PACKAGES.mapNotNull { pkg ->
            runCatching { pm.getLaunchIntentForPackage(pkg) }.getOrNull()?.apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
        }
        if (intents.isEmpty()) return false
        val a11y = LiveA11yService.instance
        if (a11y != null) {
            for (intent in intents) {
                if (a11y.launchIntent(intent)) return true
            }
        }
        for (intent in intents) {
            if (runCatching { app.startActivity(intent); true }.getOrDefault(false)) return true
        }
        return postFullScreenFallback(app, intents.first())
    }

    fun copyToClipboard(app: Context, text: String) {
        if (text.isBlank()) return
        runCatching {
            val cm = app.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return
            cm.setPrimaryClip(ClipData.newPlainText("语锚Live · Gemini 简报", text))
            FishLiveStore.lastSniffedClipboard = text.trim()
        }
    }

    private fun postFullScreenFallback(app: Context, intent: Intent): Boolean = runCatching {
        val nm = app.getSystemService(NotificationManager::class.java) ?: return@runCatching false
        if (nm.getNotificationChannel(CHANNEL_ID) == null) {
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL_ID, "Gemini Live 切回直达", NotificationManager.IMPORTANCE_HIGH).apply {
                    lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                },
            )
        }
        val pi = PendingIntent.getActivity(app, NOTIF_ID, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val notif = Notification.Builder(app, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_live)
            .setContentTitle("⚡ 切回 Gemini Live")
            .setContentText("简报已写入剪贴板，点击直达 Gemini")
            .setCategory(Notification.CATEGORY_CALL)
            .setFullScreenIntent(pi, true)
            .setContentIntent(pi)
            .setAutoCancel(true)
            .setTimeoutAfter(30_000L)
            .build()
        nm.notify(NOTIF_ID, notif)
        true
    }.getOrDefault(false)
}
