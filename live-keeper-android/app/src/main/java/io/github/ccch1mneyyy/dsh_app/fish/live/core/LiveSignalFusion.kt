package io.github.ccch1mneyyy.dsh_app.fish.live.core

data class KernelAppOpsResult(
    val available: Boolean = false,
    val micRunning: Boolean = false,
    val cameraRunning: Boolean = false,
    val screenRunning: Boolean = false,
    val matchedPackage: String = "",
    val probedAtElapsedMs: Long = 0L,
    val sourceSummary: String = "",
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
 * Pure JVM multi-section parser for Shizuku shell `dumpsys media_projection`, `dumpsys display`,
 * `dumpsys media.camera`, `dumpsys activity services`, and `cmd appops get`.
 */
object ShizukuDumpsysParser {
    private const val FGS_TYPE_MEDIA_PROJECTION = 0x20
    private const val FGS_TYPE_CAMERA = 0x40
    private const val FGS_TYPE_MICROPHONE = 0x80

    private val FGS_HEX_RE = Regex("foregroundservicetype\\s*=\\s*0x([0-9a-f]+)", RegexOption.IGNORE_CASE)
    private val FGS_DEC_RE = Regex("foregroundservicetype\\s*=\\s*(\\d+)\\b", RegexOption.IGNORE_CASE)
    private val OWNER_PKG_RE = Regex("""ownerpackagename\s*[:=]\s*([^\s,;}]+)""", RegexOption.IGNORE_CASE)

    fun parse(output: String, probedAtElapsedMs: Long = 0L): KernelAppOpsResult {
        if (output.isBlank()) {
            return KernelAppOpsResult(available = false, probedAtElapsedMs = probedAtElapsedMs)
        }
        var section = ""
        var micRunning = false
        var camRunning = false
        var screenRunning = false
        var matchedPkg = ""
        val tags = LinkedHashSet<String>()
        val appopsLines = StringBuilder()

        var inActiveCameraClients = false
        var anyActiveCameraClient = false
        var inGeminiFgsService = false
        var currentServiceForeground = false

        fun markMatch(pkg: String?) {
            if (matchedPkg.isEmpty() && !pkg.isNullOrBlank()) matchedPkg = pkg
        }

        fun findGeminiPkg(lineLower: String): String? =
            GeminiNodeMatcher.GEMINI_PACKAGES.firstOrNull { lineLower.contains(it) }

        for (rawLine in output.lineSequence()) {
            val line = rawLine.trim()
            if (line.isEmpty()) continue
            when (line) {
                "=== MEDIA_PROJECTION ===" -> { section = "MP"; continue }
                "=== DISPLAY_VIRTUAL ===" -> { section = "VDISP"; continue }
                "=== CAMERA ===" -> { section = "CAM"; inActiveCameraClients = false; continue }
                "=== AUDIO ===" -> { section = "AUDIO"; continue }
                "=== FGS ===" -> { section = "FGS"; inGeminiFgsService = false; currentServiceForeground = false; continue }
                "=== APPOPS ===" -> { section = "APPOPS"; continue }
            }

            val lower = line.lowercase()
            val geminiPkg = findGeminiPkg(lower)

            when (section) {
                "MP" -> {
                    val isInactive = lower.contains("mprojectiongrant=null") ||
                        lower.contains("mprojectiongrant: null") ||
                        lower.contains("stopped=true") ||
                        lower.contains("isstopped=true") ||
                        lower.contains("mstopped=true") ||
                        lower.contains("ended=true") ||
                        lower.contains("revoked=true") ||
                        lower.contains("history") ||
                        lower.contains("previous")
                    if (geminiPkg != null && !isInactive) {
                        screenRunning = true
                        markMatch(geminiPkg)
                        tags.add("mp")
                    }
                }

                "VDISP" -> {
                    val ownerHit = OWNER_PKG_RE.find(lower)?.groupValues?.getOrNull(1)?.let { owner ->
                        GeminiNodeMatcher.GEMINI_PACKAGES.any { owner.contains(it) }
                    } == true
                    val isOwnerMatch = ownerHit ||
                        (geminiPkg != null && (lower.contains("uniqueid=\"virtual:$geminiPkg") || lower.contains("virtualdisplay")))
                    if (geminiPkg != null && isOwnerMatch && !lower.contains("state_off") && !lower.contains("state=off")) {
                        screenRunning = true
                        markMatch(geminiPkg)
                        tags.add("vdisp")
                    }
                }

                "AUDIO" -> {
                    val isRecLine = lower.contains("rec_active") ||
                        lower.contains("audiorecording") ||
                        lower.contains("source=") ||
                        lower.contains("recording")
                    if (geminiPkg != null && isRecLine && !lower.contains("stopped")) {
                        micRunning = true
                        markMatch(geminiPkg)
                        tags.add("audio")
                    }
                }

                "CAM" -> {
                    if (lower.startsWith("active camera clients:")) {
                        if (lower.contains("[]") || lower.contains("no active")) {
                            inActiveCameraClients = false
                        } else {
                            inActiveCameraClients = true
                            if (lower.contains("camera id:") || lower.contains("pid:") || lower.contains("client package name:")) {
                                anyActiveCameraClient = true
                            }
                        }
                    } else if (lower.contains("no active camera clients")) {
                        inActiveCameraClients = false
                    }
                    if (inActiveCameraClients && (lower.contains("camera id:") || lower.contains("pid:") || lower.contains("state: 2"))) {
                        anyActiveCameraClient = true
                    }
                    if (geminiPkg != null && (
                            lower.contains("client package name") ||
                                lower.contains("state_active") ||
                                lower.contains("is open") ||
                                inActiveCameraClients
                            )
                    ) {
                        camRunning = true
                        markMatch(geminiPkg)
                        tags.add("cam")
                    }
                }

                "FGS" -> {
                    if (line.contains("ServiceRecord{")) {
                        inGeminiFgsService = geminiPkg != null
                        currentServiceForeground = false
                        if (geminiPkg != null) markMatch(geminiPkg)
                    }
                    if (lower.contains("isforeground=true")) {
                        currentServiceForeground = true
                    } else if (lower.contains("isforeground=false")) {
                        currentServiceForeground = false
                    }
                    val activeFgsLine = (inGeminiFgsService || geminiPkg != null || lower.contains("isforeground=true")) &&
                        (currentServiceForeground || lower.contains("isforeground=true"))
                    if (activeFgsLine && lower.contains("foregroundservicetype=")) {
                        var mask = 0
                        FGS_HEX_RE.find(lower)?.groupValues?.getOrNull(1)?.toIntOrNull(16)?.let { mask = it }
                        if (mask == 0) {
                            FGS_DEC_RE.find(lower)?.groupValues?.getOrNull(1)?.toIntOrNull()?.let { mask = it }
                        }
                        if ((mask and FGS_TYPE_MEDIA_PROJECTION) != 0 || lower.contains("mediaprojection")) {
                            screenRunning = true
                            tags.add("fgs")
                        }
                        if ((mask and FGS_TYPE_CAMERA) != 0 || lower.contains("camera")) {
                            camRunning = true
                            tags.add("fgs")
                        }
                        if ((mask and FGS_TYPE_MICROPHONE) != 0 || lower.contains("microphone")) {
                            micRunning = true
                            tags.add("fgs")
                        }
                    }
                }

                "APPOPS", "" -> {
                    appopsLines.appendLine(line)
                }
            }
        }

        val appopsRes = ShizukuAppOpsParser.parse(appopsLines.toString(), probedAtElapsedMs)
        if (appopsRes.micRunning || appopsRes.cameraRunning || appopsRes.screenRunning) {
            micRunning = micRunning || appopsRes.micRunning
            camRunning = camRunning || appopsRes.cameraRunning
            screenRunning = screenRunning || appopsRes.screenRunning
            markMatch(appopsRes.matchedPackage)
            tags.add("appops")
        }

        if (!camRunning && anyActiveCameraClient && (micRunning || screenRunning)) {
            camRunning = true
            tags.add("cam_active")
        }

        return KernelAppOpsResult(
            available = true,
            micRunning = micRunning,
            cameraRunning = camRunning,
            screenRunning = screenRunning,
            matchedPackage = matchedPkg,
            probedAtElapsedMs = probedAtElapsedMs,
            sourceSummary = tags.joinToString("+"),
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
 * Pure JVM matcher for system status-bar / overlay screen-share chips, camera privacy chips,
 * Gemini floating Live overlays, and competing foreground mic/call apps.
 */
object SystemWindowSignalMatcher {
    private val SCREEN_SHARE_TEXTS = listOf(
        "正在共享屏幕",
        "共享屏幕",
        "屏幕共享",
        "屏幕共享中",
        "共享中",
        "正在共享您的屏幕",
        "正在共享",
        "正在投屏",
        "投屏中",
        "投屏",
        "正在录制屏幕",
        "录屏中",
        "录屏",
        "停止共享",
        "停止投屏",
        "sharing your screen",
        "screen sharing",
        "casting screen",
        "stop sharing",
        "media projection",
        "screen_cast",
        "projection",
    )

    private val SCREEN_SHARE_IDS = listOf(
        "screen_record",
        "screen_share",
        "screen_cast",
        "cast_indicator",
        "mediaprojection",
        "media_projection",
        "projection",
        "cast_chip",
        "ongoing_cast",
        "share_screen",
        "screen_share_chip",
    )

    private val CAMERA_PRIVACY_TEXTS = listOf(
        "正在使用相机",
        "正在使用摄像头",
        "相机正在使用",
        "摄像头正在使用",
        "using camera",
        "camera in use",
        "相机",
        "摄像头",
        "camera",
    )

    private val CAMERA_PRIVACY_IDS = listOf(
        "camera_indicator",
        "camera_privacy",
        "ongoing_privacy_camera",
    )

    private val PRIVACY_CHIP_IDS = listOf(
        "privacy_chip",
        "ongoing_privacy",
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

    /**
     * Strictly for `com.android.systemui` / `android` non-Settings status-bar windows.
     */
    fun hasSystemCameraIndicator(texts: Collection<String>, viewIds: Collection<String>): Boolean {
        val idHit = viewIds.any { raw ->
            val low = raw.trim().lowercase()
            low.isNotEmpty() && CAMERA_PRIVACY_IDS.any { low.contains(it) }
        }
        if (idHit) return true
        val textCamHit = texts.any { raw ->
            val low = raw.trim().lowercase()
            low.isNotEmpty() && CAMERA_PRIVACY_TEXTS.any { low.contains(it) }
        }
        if (textCamHit) return true
        val hasPrivacyChipId = viewIds.any { raw ->
            val low = raw.trim().lowercase()
            low.isNotEmpty() && PRIVACY_CHIP_IDS.any { low.contains(it) }
        }
        return hasPrivacyChipId && texts.any { raw ->
            val low = raw.trim().lowercase()
            low.contains("相机") || low.contains("摄像头") || low.contains("camera")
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
