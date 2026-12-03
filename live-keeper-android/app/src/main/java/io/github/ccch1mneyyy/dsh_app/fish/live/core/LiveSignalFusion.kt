package io.github.ccch1mneyyy.dsh_app.fish.live.core

data class KernelAppOpsResult(
    val available: Boolean = false,
    val micRunning: Boolean = false,
    val cameraRunning: Boolean = false,
    val screenRunning: Boolean = false,
    val matchedPackage: String = "",
    val probedAtElapsedMs: Long = 0L,
)

/**
 * Pure JVM parser for `cmd appops get <pkg> RECORD_AUDIO/CAMERA/PROJECT_MEDIA` output via Shizuku.
 */
object ShizukuAppOpsParser {
    private val RUNNING_OP_REGEX = Regex("\\brunning(?:start)?\\b", RegexOption.IGNORE_CASE)

    fun parse(output: String, probedAtElapsedMs: Long = 0L): KernelAppOpsResult {
        if (output.isBlank()) return KernelAppOpsResult(available = true, probedAtElapsedMs = probedAtElapsedMs)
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
            val lower = line.lowercase()
            val isRunning = RUNNING_OP_REGEX.containsMatchIn(line) ||
                lower.contains("running:") ||
                lower.contains("state=running")
            if (!isRunning) continue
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
        return KernelAppOpsResult(
            available = true,
            micRunning = micRunning,
            cameraRunning = camRunning,
            screenRunning = screenRunning,
            matchedPackage = matchedPkg,
            probedAtElapsedMs = probedAtElapsedMs,
        )
    }
}

/**
 * Pure JVM reducer for Android UsageEvents foreground-service lifecycle (`FOREGROUND_SERVICE_START` / `STOP`).
 */
object FgsStateReducer {
    const val EVENT_FGS_START = 19
    const val EVENT_FGS_STOP = 20

    fun reduce(events: List<Pair<String, Int>>, initialActive: Boolean): Boolean {
        var active = initialActive
        for ((pkg, eventType) in events) {
            if (pkg.trim() !in GeminiNodeMatcher.GEMINI_PACKAGES) continue
            when (eventType) {
                EVENT_FGS_START -> active = true
                EVENT_FGS_STOP -> active = false
            }
        }
        return active
    }
}

/**
 * Pure JVM matcher for system status-bar / overlay screen-share chips, Gemini floating Live overlays,
 * and competing foreground mic/call apps.
 */
object SystemWindowSignalMatcher {
    private val SCREEN_SHARE_TEXTS = listOf(
        "正在共享屏幕",
        "共享屏幕",
        "屏幕共享",
        "屏幕共享中",
        "正在共享您的屏幕",
        "正在投屏",
        "投屏中",
        "正在录制屏幕",
        "录屏中",
        "停止共享",
        "停止投屏",
        "sharing your screen",
        "screen sharing",
        "casting screen",
        "stop sharing",
        "media projection",
    )

    private val SCREEN_SHARE_IDS = listOf(
        "screen_record",
        "screen_share",
        "mediaprojection",
        "media_projection",
        "cast_chip",
        "ongoing_cast",
        "share_screen",
    )

    private val GEMINI_OVERLAY_TEXTS = listOf(
        "live",
        "正在聆听",
        "正在收听",
        "暂停",
        "静音",
        "挂断",
        "结束",
        "共享屏幕",
    )

    private val GEMINI_OVERLAY_IDS = listOf(
        "end_call",
        "live_",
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
        "com.android.soundrecorder",
        "com.vivo.soundrecorder",
        "com.iqoo.soundrecorder",
        "com.ss.android.ugc.aweme",
        "com.smile.gifmaker",
    )

    fun hasSystemScreenShareIndicator(texts: Collection<String>, viewIds: Collection<String>): Boolean {
        val textHit = texts.any { raw ->
            val low = raw.trim().lowercase()
            low.isNotEmpty() && SCREEN_SHARE_TEXTS.any { low.contains(it) }
        }
        if (textHit) return true
        return viewIds.any { raw ->
            val low = raw.trim().lowercase()
            low.isNotEmpty() && SCREEN_SHARE_IDS.any { low.contains(it) }
        }
    }

    fun hasGeminiFloatingLiveIndicator(
        texts: Collection<String>,
        viewIds: Collection<String>,
        hasOverlayWindow: Boolean,
    ): Boolean {
        if (hasOverlayWindow) return true
        val textHit = texts.any { raw ->
            val low = raw.trim().lowercase()
            low.isNotEmpty() && GEMINI_OVERLAY_TEXTS.any { low.contains(it) }
        }
        if (textHit) return true
        return viewIds.any { raw ->
            val low = raw.trim().lowercase()
            low.isNotEmpty() && GEMINI_OVERLAY_IDS.any { low.contains(it) }
        }
    }

    fun isOtherCommForeground(frontPkg: String?): Boolean {
        val p = frontPkg?.trim().orEmpty()
        return p.isNotEmpty() && p in OTHER_COMM_PACKAGES
    }
}
