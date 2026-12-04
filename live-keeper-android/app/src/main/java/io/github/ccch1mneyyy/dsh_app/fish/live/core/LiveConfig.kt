package io.github.ccch1mneyyy.dsh_app.fish.live.core

object LiveCheckMode {
    const val ANY_LIVE = "any_live"
    const val VISUAL_LIVE = "visual_live"
    const val SCREEN_SHARE_REQUIRED = "screen_share_required"
    const val CAMERA_REQUIRED = "camera_required"

    val ALL = listOf(ANY_LIVE, VISUAL_LIVE, SCREEN_SHARE_REQUIRED, CAMERA_REQUIRED)

    fun normalize(raw: String?): String {
        val norm = raw?.trim()?.lowercase().orEmpty()
        return if (norm in ALL) norm else ANY_LIVE
    }

    fun label(mode: String): String = when (normalize(mode)) {
        VISUAL_LIVE -> "语音+看屏/摄像头"
        SCREEN_SHARE_REQUIRED -> "必须共享屏幕"
        CAMERA_REQUIRED -> "必须开启摄像头"
        else -> "仅语音/任意Live"
    }
}

object LaunchMode {
    const val INJECT_AND_LIVE = "inject_and_live"
    const val DIRECT_LIVE = "direct_live"

    fun normalize(raw: String?): String =
        if (raw?.trim()?.lowercase() == DIRECT_LIVE) DIRECT_LIVE else INJECT_AND_LIVE
}

/**
 * 免发版可调的运行配置与坐标标定持久化模型。
 */
data class LiveConfig(
    val keeperEnabled: Boolean = true,
    val strictMode: Boolean = true,
    val checkMode: String = LiveCheckMode.ANY_LIVE,
    val defaultLaunchMode: String = LaunchMode.INJECT_AND_LIVE,
    val activeStartMin: Int = 8 * 60,
    val activeEndMin: Int = 22 * 60 + 30,
    val quietEnabled: Boolean = true,
    val quietStartMin: Int = 12 * 60,
    val quietEndMin: Int = 13 * 60 + 30,
    val dropGraceSec: Int = 8,
    val geminiTextBufferSec: Int = 180,
    val connectingWindowSec: Int = 20,
    val autoPullCooldownSec: Int = 40,
    val textQuotaRatio: Int = 3,
    val mutedPauseSec: Int = 60,
    val postLiveMinSessionSec: Int = 120,
    val headsetAcousticRecall: Boolean = true,
    val cueCapsuleEnabled: Boolean = false,
    val clipboardSniffEnabled: Boolean = true,
    val autoDropLockEnabled: Boolean = true,
    val activeTemplateId: String = "strict_push",
    val liveBtnX: Float = -1f,
    val liveBtnY: Float = -1f,
    val shareBtnX: Float = -1f,
    val shareBtnY: Float = -1f,
    val cameraBtnX: Float = -1f,
    val cameraBtnY: Float = -1f,
    val emergencyDay: String = "",
    val emergencyUsedCount: Int = 0,
    val emergencyUntilWall: Long = 0L,
    val emergencyDailyCap: Int = 2,
    val emergencyDurationMin: Int = 10,
    val fishEngineAutoHeal: Boolean = false,
    val fishEngineHoldSec: Int = 10,
    val fishEngineHealCooldownMin: Int = 10,
    val fishEngineHealMaxPerHour: Int = 3,
    val silenceKeepaliveEnabled: Boolean = true,
    val silenceKeepaliveIntervalSec: Int = 95,
    val silenceKeepalivePhrase: String = DEFAULT_SILENCE_KEEPALIVE_PHRASE,
    val keepScreenAwakeInLive: Boolean = true,
    val autoReconnectOnSilenceDrop: Boolean = true,
    val antiTamperEnabled: Boolean = true,
    val autoStartWatchdogEnabled: Boolean = true,
    val safeWhitelistPackages: List<String> = emptyList(),
) {
    fun normalized(): LiveConfig = copy(
        checkMode = LiveCheckMode.normalize(checkMode),
        defaultLaunchMode = LaunchMode.normalize(defaultLaunchMode),
        activeStartMin = activeStartMin.coerceIn(0, 1439),
        activeEndMin = activeEndMin.coerceIn(0, 1439),
        quietStartMin = quietStartMin.coerceIn(0, 1439),
        quietEndMin = quietEndMin.coerceIn(0, 1439),
        dropGraceSec = dropGraceSec.coerceIn(5, 300),
        geminiTextBufferSec = geminiTextBufferSec.coerceIn(30, 1800),
        connectingWindowSec = connectingWindowSec.coerceIn(10, 45),
        autoPullCooldownSec = autoPullCooldownSec.coerceIn(15, 300),
        textQuotaRatio = textQuotaRatio.coerceIn(1, 10),
        mutedPauseSec = mutedPauseSec.coerceIn(15, 300),
        postLiveMinSessionSec = postLiveMinSessionSec.coerceIn(30, 600),
        emergencyDailyCap = emergencyDailyCap.coerceIn(1, 5),
        emergencyDurationMin = emergencyDurationMin.coerceIn(3, 30),
        fishEngineHoldSec = fishEngineHoldSec.coerceIn(5, 20),
        fishEngineHealCooldownMin = fishEngineHealCooldownMin.coerceIn(2, 60),
        fishEngineHealMaxPerHour = fishEngineHealMaxPerHour.coerceIn(1, 6),
        silenceKeepaliveIntervalSec = silenceKeepaliveIntervalSec.coerceIn(45, 240),
        silenceKeepalivePhrase = silenceKeepalivePhrase.trim().take(120).ifBlank { DEFAULT_SILENCE_KEEPALIVE_PHRASE },
        safeWhitelistPackages = safeWhitelistPackages.map { it.trim() }.filter { it.isNotEmpty() }.distinct().take(24),
    )

    fun hasCalibratedLive(): Boolean = liveBtnX in 0.02f..0.98f && liveBtnY in 0.02f..0.98f
    fun hasCalibratedShare(): Boolean = shareBtnX in 0.02f..0.98f && shareBtnY in 0.02f..0.98f
    fun hasCalibratedCamera(): Boolean = cameraBtnX in 0.02f..0.98f && cameraBtnY in 0.02f..0.98f

    fun toMap(): Map<String, Any?> = linkedMapOf(
        "keeperEnabled" to keeperEnabled,
        "strictMode" to strictMode,
        "checkMode" to checkMode,
        "defaultLaunchMode" to defaultLaunchMode,
        "activeStartMin" to activeStartMin,
        "activeEndMin" to activeEndMin,
        "quietEnabled" to quietEnabled,
        "quietStartMin" to quietStartMin,
        "quietEndMin" to quietEndMin,
        "dropGraceSec" to dropGraceSec,
        "geminiTextBufferSec" to geminiTextBufferSec,
        "connectingWindowSec" to connectingWindowSec,
        "autoPullCooldownSec" to autoPullCooldownSec,
        "textQuotaRatio" to textQuotaRatio,
        "mutedPauseSec" to mutedPauseSec,
        "postLiveMinSessionSec" to postLiveMinSessionSec,
        "headsetAcousticRecall" to headsetAcousticRecall,
        "cueCapsuleEnabled" to cueCapsuleEnabled,
        "clipboardSniffEnabled" to clipboardSniffEnabled,
        "autoDropLockEnabled" to autoDropLockEnabled,
        "activeTemplateId" to activeTemplateId,
        "liveBtnX" to liveBtnX.toDouble(),
        "liveBtnY" to liveBtnY.toDouble(),
        "shareBtnX" to shareBtnX.toDouble(),
        "shareBtnY" to shareBtnY.toDouble(),
        "cameraBtnX" to cameraBtnX.toDouble(),
        "cameraBtnY" to cameraBtnY.toDouble(),
        "emergencyDay" to emergencyDay,
        "emergencyUsedCount" to emergencyUsedCount,
        "emergencyUntilWall" to emergencyUntilWall,
        "emergencyDailyCap" to emergencyDailyCap,
        "emergencyDurationMin" to emergencyDurationMin,
        "fishEngineAutoHeal" to fishEngineAutoHeal,
        "fishEngineHoldSec" to fishEngineHoldSec,
        "fishEngineHealCooldownMin" to fishEngineHealCooldownMin,
        "fishEngineHealMaxPerHour" to fishEngineHealMaxPerHour,
        "silenceKeepaliveEnabled" to silenceKeepaliveEnabled,
        "silenceKeepaliveIntervalSec" to silenceKeepaliveIntervalSec,
        "silenceKeepalivePhrase" to silenceKeepalivePhrase,
        "keepScreenAwakeInLive" to keepScreenAwakeInLive,
        "autoReconnectOnSilenceDrop" to autoReconnectOnSilenceDrop,
        "antiTamperEnabled" to antiTamperEnabled,
        "autoStartWatchdogEnabled" to autoStartWatchdogEnabled,
        "safeWhitelistPackages" to safeWhitelistPackages,
    )

    fun toJson(): String = LiveJson.encode(toMap())

    companion object {
        const val DEFAULT_SILENCE_KEEPALIVE_PHRASE = "继续静默监考，我在专注做题，保持在线回个在就行"

        fun fromJson(json: String): LiveConfig {
            if (json.isBlank()) return LiveConfig()
            val m = runCatching { LiveJson.parse(json) as? Map<*, *> }.getOrNull() ?: return LiveConfig()
            return fromMap(m)
        }

        fun fromMap(m: Map<*, *>): LiveConfig = LiveConfig(
            keeperEnabled = m["keeperEnabled"] != false,
            strictMode = m["strictMode"] != false,
            checkMode = (m["checkMode"] as? String) ?: LiveCheckMode.ANY_LIVE,
            defaultLaunchMode = (m["defaultLaunchMode"] as? String) ?: LaunchMode.INJECT_AND_LIVE,
            activeStartMin = (m["activeStartMin"] as? Number)?.toInt() ?: 8 * 60,
            activeEndMin = (m["activeEndMin"] as? Number)?.toInt() ?: 22 * 60 + 30,
            quietEnabled = m["quietEnabled"] != false,
            quietStartMin = (m["quietStartMin"] as? Number)?.toInt() ?: 12 * 60,
            quietEndMin = (m["quietEndMin"] as? Number)?.toInt() ?: 13 * 60 + 30,
            dropGraceSec = (m["dropGraceSec"] as? Number)?.toInt() ?: 8,
            geminiTextBufferSec = (m["geminiTextBufferSec"] as? Number)?.toInt() ?: 180,
            connectingWindowSec = (m["connectingWindowSec"] as? Number)?.toInt() ?: 20,
            autoPullCooldownSec = (m["autoPullCooldownSec"] as? Number)?.toInt() ?: 40,
            textQuotaRatio = (m["textQuotaRatio"] as? Number)?.toInt() ?: 3,
            mutedPauseSec = (m["mutedPauseSec"] as? Number)?.toInt() ?: 60,
            postLiveMinSessionSec = (m["postLiveMinSessionSec"] as? Number)?.toInt() ?: 120,
            headsetAcousticRecall = m["headsetAcousticRecall"] != false,
            cueCapsuleEnabled = m["cueCapsuleEnabled"] == true,
            clipboardSniffEnabled = m["clipboardSniffEnabled"] != false,
            autoDropLockEnabled = m["autoDropLockEnabled"] != false,
            activeTemplateId = (m["activeTemplateId"] as? String)?.ifBlank { "strict_push" } ?: "strict_push",
            liveBtnX = (m["liveBtnX"] as? Number)?.toFloat() ?: -1f,
            liveBtnY = (m["liveBtnY"] as? Number)?.toFloat() ?: -1f,
            shareBtnX = (m["shareBtnX"] as? Number)?.toFloat() ?: -1f,
            shareBtnY = (m["shareBtnY"] as? Number)?.toFloat() ?: -1f,
            cameraBtnX = (m["cameraBtnX"] as? Number)?.toFloat() ?: -1f,
            cameraBtnY = (m["cameraBtnY"] as? Number)?.toFloat() ?: -1f,
            emergencyDay = (m["emergencyDay"] as? String).orEmpty(),
            emergencyUsedCount = (m["emergencyUsedCount"] as? Number)?.toInt() ?: 0,
            emergencyUntilWall = (m["emergencyUntilWall"] as? Number)?.toLong() ?: 0L,
            emergencyDailyCap = (m["emergencyDailyCap"] as? Number)?.toInt() ?: 2,
            emergencyDurationMin = (m["emergencyDurationMin"] as? Number)?.toInt() ?: 10,
            fishEngineAutoHeal = m["fishEngineAutoHeal"] == true,
            fishEngineHoldSec = (m["fishEngineHoldSec"] as? Number)?.toInt() ?: 10,
            fishEngineHealCooldownMin = (m["fishEngineHealCooldownMin"] as? Number)?.toInt() ?: 10,
            fishEngineHealMaxPerHour = (m["fishEngineHealMaxPerHour"] as? Number)?.toInt() ?: 3,
            silenceKeepaliveEnabled = m["silenceKeepaliveEnabled"] != false,
            silenceKeepaliveIntervalSec = (m["silenceKeepaliveIntervalSec"] as? Number)?.toInt() ?: 95,
            silenceKeepalivePhrase = (m["silenceKeepalivePhrase"] as? String) ?: DEFAULT_SILENCE_KEEPALIVE_PHRASE,
            keepScreenAwakeInLive = m["keepScreenAwakeInLive"] != false,
            autoReconnectOnSilenceDrop = m["autoReconnectOnSilenceDrop"] != false,
            antiTamperEnabled = m["antiTamperEnabled"] != false,
            autoStartWatchdogEnabled = m["autoStartWatchdogEnabled"] != false,
            safeWhitelistPackages = (m["safeWhitelistPackages"] as? List<*>)
                ?.mapNotNull { (it as? String)?.trim()?.takeIf { s -> s.isNotEmpty() } }
                ?: emptyList(),
        ).normalized()
    }
}

sealed interface EmergencyPassOutcome {
    data class Granted(val updatedConfig: LiveConfig, val untilWall: Long, val remainingToday: Int) : EmergencyPassOutcome
    data class Refused(val reason: String) : EmergencyPassOutcome
}

object ScheduleAndGatePolicy {
    fun inMinuteWindow(minuteOfDay: Int, startMin: Int, endMin: Int): Boolean {
        val m = minuteOfDay.coerceIn(0, 1439)
        if (startMin == endMin) return false
        return if (startMin < endMin) {
            m in startMin until endMin
        } else {
            m >= startMin || m < endMin
        }
    }

    fun isWithinStrictWindow(minuteOfDay: Int, cfg: LiveConfig): Boolean {
        if (!cfg.keeperEnabled || !cfg.strictMode) return false
        if (!inMinuteWindow(minuteOfDay, cfg.activeStartMin, cfg.activeEndMin)) return false
        if (cfg.quietEnabled && inMinuteWindow(minuteOfDay, cfg.quietStartMin, cfg.quietEndMin)) return false
        return true
    }

    fun isEmergencyActive(nowWall: Long, cfg: LiveConfig): Boolean = cfg.emergencyUntilWall > nowWall

    fun requestEmergencyPass(today: String, nowWall: Long, cfg: LiveConfig): EmergencyPassOutcome {
        val usedToday = if (cfg.emergencyDay == today) cfg.emergencyUsedCount else 0
        if (isEmergencyActive(nowWall, cfg)) {
            return EmergencyPassOutcome.Granted(
                updatedConfig = cfg,
                untilWall = cfg.emergencyUntilWall,
                remainingToday = (cfg.emergencyDailyCap - usedToday).coerceAtLeast(0),
            )
        }
        if (usedToday >= cfg.emergencyDailyCap) {
            return EmergencyPassOutcome.Refused("今日休战放行次数已用完（上限 ${cfg.emergencyDailyCap} 次）")
        }
        val nextUntil = nowWall + cfg.emergencyDurationMin * 60_000L
        val nextUsed = usedToday + 1
        val nextCfg = cfg.copy(
            emergencyDay = today,
            emergencyUsedCount = nextUsed,
            emergencyUntilWall = nextUntil,
        )
        return EmergencyPassOutcome.Granted(
            updatedConfig = nextCfg,
            untilWall = nextUntil,
            remainingToday = (cfg.emergencyDailyCap - nextUsed).coerceAtLeast(0),
        )
    }

    fun formatMinutesOfDay(min: Int): String {
        val norm = min.coerceIn(0, 1439)
        return "%02d:%02d".format(norm / 60, norm % 60)
    }
}
