package io.github.ccch1mneyyy.dsh_app.fish.live.a11y

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.content.Context
import android.content.Intent
import android.graphics.Path
import android.os.Build
import android.provider.Settings
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import io.github.ccch1mneyyy.dsh_app.fish.live.core.GeminiNodeMatcher
import io.github.ccch1mneyyy.dsh_app.fish.live.core.HarvestedBlock
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveTamperPolicy
import io.github.ccch1mneyyy.dsh_app.fish.live.core.ReplyHarvester
import io.github.ccch1mneyyy.dsh_app.fish.live.core.SafeForegroundPolicy
import io.github.ccch1mneyyy.dsh_app.fish.live.data.FishLiveStore
import io.github.ccch1mneyyy.dsh_app.fish.live.service.KeepAliveWatchdog
import io.github.ccch1mneyyy.dsh_app.fish.live.service.LiveKeeperService
import io.github.ccch1mneyyy.dsh_app.fish.live.service.LiveSignalEngine

class LiveA11yService : AccessibilityService() {

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
        val app = applicationContext ?: this
        FishLiveStore.init(app)
        if (FishLiveStore.config(app).keeperEnabled) {
            LiveKeeperService.ensureRunning(app)
            KeepAliveWatchdog.schedule(app)
        }
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val pkg = event?.packageName?.toString()?.trim()
        if (!pkg.isNullOrEmpty() && !SafeForegroundPolicy.isInputMethodPackage(pkg)) {
            val isWindowSwitch = event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
            val isTransientSys = pkg == "com.android.systemui" && !isWindowSwitch
            if (!isTransientSys && (isWindowSwitch || latestFrontPackage.isNullOrBlank())) {
                val prev = latestFrontPackage
                latestFrontPackage = pkg
                if (prev != pkg) {
                    if (!GeminiNodeMatcher.isGeminiPackage(pkg)) {
                        latestGeminiScreenText = null
                    }
                    LiveSignalEngine.notifySignalChanged(applicationContext)
                }
            }
        }
        val nowWall = System.currentTimeMillis()
        if (!LiveKeeperService.isRunning && nowWall - lastKeeperReviveWallMs >= 60_000L) {
            lastKeeperReviveWallMs = nowWall
            val app = applicationContext ?: this
            FishLiveStore.init(app)
            if (FishLiveStore.config(app).keeperEnabled) {
                LiveKeeperService.ensureRunning(app)
                KeepAliveWatchdog.schedule(app)
            }
        }
        val frontPkg = latestFrontPackage
        if (GeminiNodeMatcher.isGeminiPackage(frontPkg) || LiveTamperPolicy.isSettingsPackage(frontPkg)) {
            val root = runCatching { rootInActiveWindow }.getOrNull()
            if (root != null) {
                try {
                    val sb = StringBuilder()
                    collectText(root, sb, 0, 120)
                    val txt = sb.toString().trim()
                    if (GeminiNodeMatcher.isGeminiPackage(frontPkg)) {
                        if (txt.isNotEmpty()) {
                            latestGeminiScreenText = txt
                            ReplyHarvester.extract(txt)?.let { latestHarvestedBlock = it }
                        } else {
                            latestGeminiScreenText = null
                        }
                    } else {
                        latestGeminiScreenText = null
                        if (txt.isNotEmpty()) {
                            LiveTamperGuard.onWindowEvaluated(this, frontPkg, txt)
                        }
                    }
                } finally {
                    @Suppress("DEPRECATION")
                    if (Build.VERSION.SDK_INT < 33) runCatching { root.recycle() }
                }
            }
        } else {
            latestGeminiScreenText = null
        }
    }

    override fun onInterrupt() = Unit

    override fun onDestroy() {
        if (instance === this) instance = null
        super.onDestroy()
    }

    fun launchIntent(intent: Intent): Boolean = runCatching {
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        startActivity(intent)
        true
    }.getOrDefault(false)

    fun performTap(xRatio: Float, yRatio: Float, onResult: ((Boolean) -> Unit)? = null): Boolean {
        val dm = resources.displayMetrics
        val maxW = (dm.widthPixels - 1).coerceAtLeast(1).toFloat()
        val maxH = (dm.heightPixels - 1).coerceAtLeast(1).toFloat()
        val px = (xRatio * dm.widthPixels).coerceIn(1f, maxW)
        val py = (yRatio * dm.heightPixels).coerceIn(1f, maxH)
        val path = Path().apply { moveTo(px, py) }
        val stroke = GestureDescription.StrokeDescription(path, 0L, 60L)
        val gesture = GestureDescription.Builder().addStroke(stroke).build()
        return dispatchGesture(
            gesture,
            object : GestureResultCallback() {
                override fun onCompleted(gestureDescription: GestureDescription?) {
                    onResult?.invoke(true)
                }

                override fun onCancelled(gestureDescription: GestureDescription?) {
                    onResult?.invoke(false)
                }
            },
            null,
        )
    }

    private fun collectText(node: AccessibilityNodeInfo, sb: StringBuilder, depth: Int, maxLenCount: Int) {
        if (depth > 20 || sb.length >= 4000) return
        if (!node.isVisibleToUser) return
        val t = node.text?.toString()?.trim().orEmpty()
        val d = node.contentDescription?.toString()?.trim().orEmpty()
        if (t.isNotEmpty()) sb.append(t).append('\n')
        else if (d.isNotEmpty() && d.length <= 80) sb.append(d).append('\n')
        val count = node.childCount.coerceAtMost(maxLenCount)
        for (i in 0 until count) {
            val child = runCatching { node.getChild(i) }.getOrNull() ?: continue
            collectText(child, sb, depth + 1, maxLenCount)
            @Suppress("DEPRECATION")
            if (Build.VERSION.SDK_INT < 33) runCatching { child.recycle() }
        }
    }

    companion object {
        @Volatile var instance: LiveA11yService? = null
            private set
        @Volatile var latestFrontPackage: String? = null
            private set
        @Volatile var latestGeminiScreenText: String? = null
            private set
        @Volatile var latestHarvestedBlock: HarvestedBlock? = null
        @Volatile private var lastKeeperReviveWallMs: Long = 0L

        fun isConnected(context: Context? = null): Boolean {
            if (instance != null) return true
            if (context == null) return false
            return runCatching {
                val enabled = Settings.Secure.getString(context.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES).orEmpty()
                enabled.contains(context.packageName)
            }.getOrDefault(false)
        }
    }
}
