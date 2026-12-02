package io.github.ccch1mneyyy.dsh_app.fish.live.core

/**
 * Pure policy for anti-tamper detection in system settings / app info / device admin pages.
 * Keeps JVM unit tests deterministic without Android SDK mocks.
 */
object LiveTamperPolicy {
    enum class Action {
        NONE,
        BACK_OUT,
        LOCK_AND_HOME,
    }

    private val SETTINGS_PACKAGES = setOf(
        "com.android.settings",
        "com.miui.securitycenter",
        "com.coloros.safecenter",
        "com.oplus.safecenter",
        "com.iqoo.secure",
        "com.vivo.permissionmanager",
        "com.huawei.systemmanager",
        "com.hihonor.systemmanager",
        "com.samsung.android.lool",
        "com.android.packageinstaller",
        "com.google.android.packageinstaller",
    )

    private val TARGET_MARKERS = listOf(
        "语锚",
        "语锚live",
        "大肥鱼",
        "dsh go",
        "dsh_app.fish",
        "livedeviceadminreceiver",
        "livea11yservice",
    )

    private val DANGER_MARKERS = listOf(
        "强行停止",
        "强制停止",
        "结束运行",
        "卸载",
        "取消激活",
        "停用此设备管理",
        "关闭此服务",
        "停止服务",
        "force stop",
        "uninstall",
        "deactivate",
        "turn off service",
    )

    private val WINDOW_DECAY_MS = 20_000L
    private val STRIKE_COOLDOWN_MS = 1_500L

    private var lastStrikeWallMs: Long = 0L
    private var consecutiveStrikes: Int = 0

    fun isSettingsPackage(pkg: String?): Boolean {
        val norm = pkg?.trim()?.lowercase().orEmpty()
        return norm in SETTINGS_PACKAGES
    }

    fun isTamperScreen(pkg: String?, screenText: String): Boolean {
        if (!isSettingsPackage(pkg)) return false
        val lower = screenText.lowercase()
        val mentionsProtectedTarget = TARGET_MARKERS.any { lower.contains(it) }
        if (!mentionsProtectedTarget) return false
        return DANGER_MARKERS.any { lower.contains(it) }
    }

    fun evaluateStrike(
        enabled: Boolean,
        emergencyBypassActive: Boolean,
        pkg: String?,
        screenText: String,
        nowWallMs: Long,
    ): Action {
        if (!enabled || emergencyBypassActive) return Action.NONE
        if (!isTamperScreen(pkg, screenText)) return Action.NONE
        if (nowWallMs - lastStrikeWallMs < STRIKE_COOLDOWN_MS) return Action.NONE
        consecutiveStrikes = if (nowWallMs - lastStrikeWallMs > WINDOW_DECAY_MS) {
            1
        } else {
            consecutiveStrikes + 1
        }
        lastStrikeWallMs = nowWallMs
        return if (consecutiveStrikes >= 2) Action.LOCK_AND_HOME else Action.BACK_OUT
    }

    fun resetForTest() {
        lastStrikeWallMs = 0L
        consecutiveStrikes = 0
    }
}
