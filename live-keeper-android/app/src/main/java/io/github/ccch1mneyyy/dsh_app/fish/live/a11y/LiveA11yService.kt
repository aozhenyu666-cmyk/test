package io.github.ccch1mneyyy.dsh_app.fish.live.a11y

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.content.Context
import android.content.Intent
import android.graphics.Path
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import io.github.ccch1mneyyy.dsh_app.fish.live.core.GeminiNodeMatcher
import io.github.ccch1mneyyy.dsh_app.fish.live.core.HarvestedBlock
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveTamperPolicy
import io.github.ccch1mneyyy.dsh_app.fish.live.core.ReplyHarvester
import io.github.ccch1mneyyy.dsh_app.fish.live.core.SafeForegroundPolicy
import io.github.ccch1mneyyy.dsh_app.fish.live.core.SystemWindowSignalMatcher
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
        val evtType = event?.eventType ?: 0
        val pkg = event?.packageName?.toString()?.trim()
        if (!pkg.isNullOrEmpty() && !SafeForegroundPolicy.isInputMethodPackage(pkg)) {
            val isWindowSwitch = evtType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
            val isWindowsChanged = evtType == AccessibilityEvent.TYPE_WINDOWS_CHANGED
            val isTransientSys = pkg == "com.android.systemui" && !isWindowSwitch
            if (!isTransientSys && (isWindowSwitch || isWindowsChanged || latestFrontPackage.isNullOrBlank())) {
                updateFrontPackageIfChanged(pkg)
            }
        } else if (evtType == AccessibilityEvent.TYPE_WINDOWS_CHANGED) {
            val activeRootPkg = runCatching {
                val r = rootInActiveWindow ?: return@runCatching null
                try {
                    r.packageName?.toString()?.trim()
                } finally {
                    @Suppress("DEPRECATION")
                    if (Build.VERSION.SDK_INT < 33) runCatching { r.recycle() }
                }
            }.getOrNull()
            if (!activeRootPkg.isNullOrEmpty() &&
                !SafeForegroundPolicy.isInputMethodPackage(activeRootPkg) &&
                activeRootPkg != "com.android.systemui"
            ) {
                updateFrontPackageIfChanged(activeRootPkg)
            }
        }
        if (GeminiNodeMatcher.isGeminiPackage(latestFrontPackage) || GeminiNodeMatcher.isGeminiPackage(pkg)) {
            lastGeminiSeenElapsedMs = SystemClock.elapsedRealtime()
        }
        refreshWindowSignals(force = false)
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

    private fun updateFrontPackageIfChanged(pkg: String) {
        val prev = latestFrontPackage
        latestFrontPackage = pkg
        if (GeminiNodeMatcher.isGeminiPackage(pkg)) {
            val nowElapsed = SystemClock.elapsedRealtime()
            lastGeminiAppWindowElapsedMs = nowElapsed
            lastGeminiSeenElapsedMs = nowElapsed
        }
        if (prev != pkg) {
            if (!GeminiNodeMatcher.isGeminiPackage(pkg)) {
                latestGeminiScreenText = null
            }
            LiveSignalEngine.notifySignalChanged(applicationContext)
        }
    }

    fun refreshWindowSignals(force: Boolean = false) {
        val nowElapsed = SystemClock.elapsedRealtime()
        if (!force && nowElapsed - lastWindowScanElapsedMs < 1_500L) return
        lastWindowScanElapsedMs = nowElapsed

        val wins = runCatching { windows }.getOrNull().orEmpty()
        var shareChipFound = false
        var camChipFound = false
        var geminiOverlayFound = false
        var activeAppPkg: String? = null
        val summaryList = ArrayList<String>(6)
        val sysUiSampleTokens = ArrayList<String>(12)

        try {
            for (w in wins) {
                val root = runCatching { w.root }.getOrNull() ?: continue
                try {
                    val rootPkg = root.packageName?.toString()?.trim().orEmpty()
                    val type = w.type
                    if (type == AccessibilityWindowInfo.TYPE_APPLICATION &&
                        (w.isActive || w.isFocused) &&
                        rootPkg.isNotEmpty() &&
                        !SafeForegroundPolicy.isInputMethodPackage(rootPkg) &&
                        rootPkg != "com.android.systemui"
                    ) {
                        activeAppPkg = rootPkg
                    }
                    val isOverlayOrSys = type == AccessibilityWindowInfo.TYPE_SYSTEM ||
                        type == AccessibilityWindowInfo.TYPE_ACCESSIBILITY_OVERLAY
                    val isGeminiWin = GeminiNodeMatcher.isGeminiPackage(rootPkg)
                    val isSysOrOemWin = rootPkg == "com.android.systemui" ||
                        rootPkg == "android" ||
                        rootPkg.startsWith("com.vivo.") ||
                        rootPkg.startsWith("com.iqoo.")

                    if (isGeminiWin) {
                        lastGeminiSeenElapsedMs = nowElapsed
                    }

                    if (!isOverlayOrSys && !isGeminiWin && !isSysOrOemWin) {
                        continue
                    }
                    if (LiveTamperPolicy.isSettingsPackage(rootPkg)) {
                        continue
                    }

                    val texts = ArrayList<String>(24)
                    val viewIds = ArrayList<String>(24)
                    collectWindowSignals(root, texts, viewIds, depth = 0, maxNodes = 80)

                    var matchedTag = ""
                    if (!isGeminiWin) {
                        if (SystemWindowSignalMatcher.hasSystemScreenShareIndicator(texts, viewIds)) {
                            shareChipFound = true
                            matchedTag = "SHARE"
                        }
                        if (rootPkg == "com.android.systemui" || rootPkg == "android") {
                            if (SystemWindowSignalMatcher.hasSystemCameraIndicator(texts, viewIds)) {
                                camChipFound = true
                                matchedTag = if (matchedTag.isEmpty()) "CAM" else "$matchedTag+CAM"
                            }
                            if (sysUiSampleTokens.size < 12) {
                                texts.take(8).forEach { if (sysUiSampleTokens.size < 12) sysUiSampleTokens.add(it.take(32)) }
                                viewIds.take(4).forEach {
                                    if (sysUiSampleTokens.size < 12) sysUiSampleTokens.add(it.substringAfter(":id/").take(32))
                                }
                            }
                        }
                    }
                    if (isGeminiWin) {
                        val isFloatingWin = type == AccessibilityWindowInfo.TYPE_SYSTEM ||
                            !GeminiNodeMatcher.isGeminiPackage(latestFrontPackage)
                        if (isFloatingWin && SystemWindowSignalMatcher.hasGeminiFloatingLiveIndicator(texts, viewIds, isFloatingWin)) {
                            geminiOverlayFound = true
                            matchedTag = "GEMINI_LIVE_OVERLAY"
                        }
                    }
                    if (matchedTag.isNotEmpty() || isOverlayOrSys || isGeminiWin) {
                        val tagSuffix = if (matchedTag.isEmpty()) "" else ":$matchedTag"
                        summaryList.add("${rootPkg.ifBlank { "?" }}:$type$tagSuffix")
                    }
                } finally {
                    @Suppress("DEPRECATION")
                    if (Build.VERSION.SDK_INT < 33) runCatching { root.recycle() }
                }
            }
        } finally {
            @Suppress("DEPRECATION")
            if (Build.VERSION.SDK_INT < 33) {
                wins.forEach { runCatching { it.recycle() } }
            }
        }

        val resolvedActive = activeAppPkg
        if (!resolvedActive.isNullOrEmpty()) {
            updateFrontPackageIfChanged(resolvedActive)
        }
        val prevShare = latestSystemShareChipActive
        val prevCam = latestSystemCameraChipActive
        val prevOverlay = latestGeminiOverlayActive
        latestSystemShareChipActive = shareChipFound
        latestSystemCameraChipActive = camChipFound
        latestGeminiOverlayActive = geminiOverlayFound
        latestWindowDebugSummary = summaryList.take(8).joinToString(" | ")
        latestSystemUiSample = sysUiSampleTokens.distinct().take(12).joinToString(", ")
        if (prevShare != shareChipFound || prevCam != camChipFound || prevOverlay != geminiOverlayFound) {
            LiveSignalEngine.notifySignalChanged(applicationContext)
        }
    }

    private fun collectWindowSignals(
        node: AccessibilityNodeInfo,
        texts: MutableList<String>,
        viewIds: MutableList<String>,
        depth: Int,
        maxNodes: Int,
    ) {
        if (depth > 10 || texts.size >= maxNodes) return
        val t = node.text?.toString()?.trim().orEmpty()
        val d = node.contentDescription?.toString()?.trim().orEmpty()
        val v = node.viewIdResourceName?.trim().orEmpty()
        if (t.isNotEmpty()) texts.add(t.take(100))
        if (d.isNotEmpty()) texts.add(d.take(100))
        if (v.isNotEmpty()) viewIds.add(v.take(120))
        val count = node.childCount.coerceAtMost(maxNodes)
        for (i in 0 until count) {
            if (texts.size >= maxNodes) break
            val child = runCatching { node.getChild(i) }.getOrNull() ?: continue
            collectWindowSignals(child, texts, viewIds, depth + 1, maxNodes)
            @Suppress("DEPRECATION")
            if (Build.VERSION.SDK_INT < 33) runCatching { child.recycle() }
        }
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
        @Volatile var latestSystemShareChipActive: Boolean = false
            private set
        @Volatile var latestSystemCameraChipActive: Boolean = false
            private set
        @Volatile var latestGeminiOverlayActive: Boolean = false
            private set
        @Volatile var lastGeminiSeenElapsedMs: Long = 0L
            private set
        @Volatile var lastGeminiAppWindowElapsedMs: Long = 0L
            private set
        @Volatile var latestWindowDebugSummary: String = ""
            private set
        @Volatile var latestSystemUiSample: String = ""
            private set
        @Volatile private var lastWindowScanElapsedMs: Long = 0L
        @Volatile private var lastKeeperReviveWallMs: Long = 0L

        fun isBound(): Boolean = instance != null

        fun resolveCurrentFrontPackage(): String? {
            val svc = instance ?: return latestFrontPackage
            val activePkg = runCatching {
                val root = svc.rootInActiveWindow ?: return@runCatching null
                try {
                    root.packageName?.toString()?.trim()
                } finally {
                    @Suppress("DEPRECATION")
                    if (Build.VERSION.SDK_INT < 33) runCatching { root.recycle() }
                }
            }.getOrNull()
            if (!activePkg.isNullOrEmpty() &&
                !SafeForegroundPolicy.isInputMethodPackage(activePkg) &&
                activePkg != "com.android.systemui"
            ) {
                if (GeminiNodeMatcher.isGeminiPackage(activePkg)) {
                    val nowElapsed = SystemClock.elapsedRealtime()
                    lastGeminiAppWindowElapsedMs = nowElapsed
                    lastGeminiSeenElapsedMs = nowElapsed
                }
                latestFrontPackage = activePkg
            }
            return latestFrontPackage
        }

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
