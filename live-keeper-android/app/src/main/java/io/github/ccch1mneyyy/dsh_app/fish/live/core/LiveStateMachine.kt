package io.github.ccch1mneyyy.dsh_app.fish.live.core

enum class KeeperState(val label: String) {
    LIVE_ONLINE("Live 在线"),
    CONNECTING("正在连接保护中"),
    TEXT_QUOTA("3:1 文字窗"),
    DROPPED("Live 已断线"),
    STANDBY("待命"),
}

enum class KeeperAction {
    NONE,
    PULL_LIVE,
    RECONNECT_LIVE_DIRECT,
    HEADSET_ACOUSTIC_RECALL,
    WAKE_AND_RECONNECT_OR_ALERT,
    SHOW_DROP_LOCK,
}

data class LiveSignalsSnapshot(
    val micRecording: Boolean = false,
    val voicePlayback: Boolean = false,
    val audioInComm: Boolean = false,
    val cameraInUse: Boolean = false,
    val virtualDisplayActive: Boolean = false,
    val geminiNotifActive: Boolean = false,
    val screenCastNotifActive: Boolean = false,
    val cameraNotifActive: Boolean = false,
    val uiLiveActive: Boolean = false,
    val screenShareText: Boolean = false,
    val inGeminiPkg: Boolean = false,
    val screenOn: Boolean = true,
    val headsetConnected: Boolean = false,
    val frontPackage: String = "",
    val mutedIdleSuspect: Boolean = false,
    val kernelAvailable: Boolean = false,
    val kernelMicRunning: Boolean = false,
    val kernelCameraRunning: Boolean = false,
    val kernelScreenRunning: Boolean = false,
    val geminiFgsActive: Boolean = false,
    val geminiNetActive: Boolean = false,
    val geminiNetBytesDelta: Long = 0L,
    val a11yScreenShareChip: Boolean = false,
    val a11yCameraChip: Boolean = false,
    val a11yGeminiOverlayActive: Boolean = false,
    val recentGeminiContext: Boolean = false,
    val otherCommForeground: Boolean = false,
    val notifListenerConnected: Boolean = false,
    val usageStatsGranted: Boolean = false,
    val a11yBound: Boolean = false,
    val perceptionHealthy: Boolean = true,
    val probeTier: String = "hardware_notif",
    val kernelSourceSummary: String = "",
) {
    val screenShareActive: Boolean
        get() = kernelScreenRunning || virtualDisplayActive || screenCastNotifActive || screenShareText || a11yScreenShareChip

    val cameraLiveActive: Boolean
        get() = kernelCameraRunning ||
            (cameraInUse && (micRecording || voicePlayback || uiLiveActive || geminiNotifActive || geminiFgsActive || recentGeminiContext || inGeminiPkg)) ||
            (a11yCameraChip && (micRecording || voicePlayback || geminiNotifActive || geminiFgsActive || recentGeminiContext || inGeminiPkg)) ||
            cameraNotifActive

    private val kernelDeniedActive: Boolean
        get() = kernelAvailable &&
            !kernelMicRunning &&
            !kernelCameraRunning &&
            !kernelScreenRunning &&
            !voicePlayback &&
            !screenShareActive

    val voiceLiveActive: Boolean
        get() = kernelMicRunning ||
            (audioInComm && (micRecording || voicePlayback)) ||
            (geminiNotifActive && !kernelDeniedActive) ||
            a11yGeminiOverlayActive ||
            (geminiFgsActive && (micRecording || voicePlayback || geminiNetActive)) ||
            (micRecording && !otherCommForeground && (
                voicePlayback ||
                    cameraInUse ||
                    screenShareActive ||
                    uiLiveActive ||
                    inGeminiPkg ||
                    geminiFgsActive ||
                    geminiNetActive ||
                    recentGeminiContext
                )) ||
            cameraLiveActive ||
            screenShareActive ||
            uiLiveActive

    fun satisfiedFor(mode: String): Boolean = when (LiveCheckMode.normalize(mode)) {
        LiveCheckMode.SCREEN_SHARE_REQUIRED -> screenShareActive
        LiveCheckMode.CAMERA_REQUIRED -> cameraLiveActive
        LiveCheckMode.VISUAL_LIVE -> screenShareActive || cameraLiveActive
        else -> voiceLiveActive
    }

    fun modeKind(): String = when {
        screenShareActive && cameraLiveActive -> "screen_and_camera"
        screenShareActive -> "screen_share"
        cameraLiveActive -> "camera"
        voiceLiveActive -> "voice"
        else -> "none"
    }

    fun voiceOnlyMissingVisual(mode: String): Boolean = voiceLiveActive && !satisfiedFor(mode)
}

data class LiveTickInput(
    val nowMs: Long,
    val dtSec: Int,
    val minuteOfDay: Int,
    val config: LiveConfig,
    val signals: LiveSignalsSnapshot,
    val connectingUntilMs: Long,
    val textWindowUntilMs: Long,
    val textQuotaRemainingSec: Int,
    val lastLiveOnlineMs: Long,
    val lastAutoPullMs: Long,
    val lastHeadsetRecallMs: Long,
    val automatorRunning: Boolean,
    val isSafeForeground: Boolean,
    val scheduleMode: String = FishLiveProtocol.MODE_LIVE_ACTIVE,
    val scheduleModeUntilMs: Long = 0L,
    val scheduleModeReason: String = "",
)

data class LiveTickOutput(
    val state: KeeperState,
    val action: KeeperAction,
    val allowDropLock: Boolean,
    val accrueEffectiveSec: Int,
    val accrueMutedPausedSec: Int,
    val spendTextQuotaSec: Int,
    val clearConnectingWindow: Boolean = false,
    val clearTextWindow: Boolean = false,
    val reason: String,
)

/**
 * 纯 JVM 可测 4 态单状态机：LIVE_ONLINE / CONNECTING / TEXT_QUOTA / DROPPED（外加休眠/非严控窗的 STANDBY）。
 */
object LiveStateMachine {
    fun evaluate(input: LiveTickInput): LiveTickOutput {
        val cfg = input.config.normalized()
        val dt = input.dtSec.coerceIn(0, 30)
        val satisfied = input.signals.satisfiedFor(cfg.checkMode)
        val emergencyActive = ScheduleAndGatePolicy.isEmergencyActive(input.nowMs, cfg)
        val inStrictSchedule = cfg.keeperEnabled &&
            !emergencyActive &&
            ScheduleAndGatePolicy.isWithinStrictWindow(input.minuteOfDay, cfg)

        // 1. Live 真在线优先判定：哪怕刚在连接窗内，一旦真信号到了立刻转正并撤销连接窗。
        if (satisfied) {
            val muted = input.signals.mutedIdleSuspect
            return LiveTickOutput(
                state = KeeperState.LIVE_ONLINE,
                action = KeeperAction.NONE,
                allowDropLock = false,
                accrueEffectiveSec = if (muted) 0 else dt,
                accrueMutedPausedSec = if (muted) dt else 0,
                spendTextQuotaSec = 0,
                clearConnectingWindow = input.connectingUntilMs > 0L,
                clearTextWindow = input.textWindowUntilMs > input.nowMs,
                reason = if (muted) "live_online_muted_paused" else "live_online_active",
            )
        }

        // 2. 正在连接 Gemini Live 的 20 秒保护窗：绝不允许任何锁页或重复拉回打断！
        if (input.connectingUntilMs > input.nowMs || input.automatorRunning) {
            return LiveTickOutput(
                state = KeeperState.CONNECTING,
                action = KeeperAction.NONE,
                allowDropLock = false,
                accrueEffectiveSec = 0,
                accrueMutedPausedSec = 0,
                spendTextQuotaSec = 0,
                reason = "connecting_protection_window",
            )
        }

        // 3. 3:1 挣来的文字对话余额窗口
        val inTextWindow = input.textWindowUntilMs > input.nowMs && input.textQuotaRemainingSec > 0
        if (inTextWindow) {
            val spend = if (input.signals.inGeminiPkg && input.signals.screenOn) dt.coerceAtMost(input.textQuotaRemainingSec) else 0
            val exhaustedAfter = input.textQuotaRemainingSec - spend <= 0
            return LiveTickOutput(
                state = if (exhaustedAfter) KeeperState.DROPPED else KeeperState.TEXT_QUOTA,
                action = if (exhaustedAfter && inStrictSchedule) KeeperAction.PULL_LIVE else KeeperAction.NONE,
                allowDropLock = false,
                accrueEffectiveSec = 0,
                accrueMutedPausedSec = 0,
                spendTextQuotaSec = spend,
                clearTextWindow = exhaustedAfter,
                reason = if (exhaustedAfter) "text_quota_exhausted" else "text_quota_active",
            )
        }

        // 3b. Dafeiyu 外部 4 态调度让行（休战/夜间/视频学/Gemini 深问窗口）
        val activeScheduleMode = if (input.scheduleModeUntilMs <= 0L || input.nowMs < input.scheduleModeUntilMs) {
            input.scheduleMode
        } else {
            FishLiveProtocol.MODE_LIVE_ACTIVE
        }
        when (activeScheduleMode) {
            FishLiveProtocol.MODE_TEXT_DEEP_DIVE -> {
                val reasonSuffix = input.scheduleModeReason.trim().takeIf { it.isNotEmpty() }?.let { ":$it" }.orEmpty()
                return LiveTickOutput(
                    state = KeeperState.TEXT_QUOTA,
                    action = KeeperAction.NONE,
                    allowDropLock = false,
                    accrueEffectiveSec = 0,
                    accrueMutedPausedSec = 0,
                    spendTextQuotaSec = 0,
                    clearTextWindow = false,
                    reason = "dafeiyu_text_deep_dive$reasonSuffix",
                )
            }
            FishLiveProtocol.MODE_LIVE_HOT_STANDBY -> {
                val reasonSuffix = input.scheduleModeReason.trim().takeIf { it.isNotEmpty() }?.let { ":$it" }.orEmpty()
                return LiveTickOutput(
                    state = KeeperState.OFF_SCHEDULE,
                    action = KeeperAction.NONE,
                    allowDropLock = false,
                    accrueEffectiveSec = 0,
                    accrueMutedPausedSec = 0,
                    spendTextQuotaSec = 0,
                    clearTextWindow = false,
                    reason = "dafeiyu_hot_standby$reasonSuffix",
                )
            }
        }

        // 4. 非严控时段 / 休战放行 / 关停：待命，不拉不锁
        if (!inStrictSchedule) {
            return LiveTickOutput(
                state = KeeperState.STANDBY,
                action = KeeperAction.NONE,
                allowDropLock = false,
                accrueEffectiveSec = 0,
                accrueMutedPausedSec = 0,
                spendTextQuotaSec = 0,
                clearTextWindow = input.textWindowUntilMs > 0L,
                reason = when {
                    !cfg.keeperEnabled -> "keeper_disabled"
                    emergencyActive -> "emergency_pass"
                    !cfg.strictMode -> "strict_mode_off"
                    else -> "outside_strict_schedule"
                },
            )
        }

        // 5. 息屏场景：耳机掉麦做轻声学召回；未戴耳机放桌面却从 Live 意外断线时，亮屏/播报提醒或自动续连
        if (!input.signals.screenOn) {
            val dropMs = if (input.lastLiveOnlineMs > 0L) (input.nowMs - input.lastLiveOnlineMs) else Long.MAX_VALUE
            val recentOnlineHeadset = input.lastLiveOnlineMs > 0L && dropMs in 15_000L..1_800_000L
            val recallCooldownOk = (input.nowMs - input.lastHeadsetRecallMs) >= 45_000L
            val recallReady = cfg.headsetAcousticRecall &&
                input.signals.headsetConnected &&
                recentOnlineHeadset &&
                recallCooldownOk
            if (recallReady) {
                return LiveTickOutput(
                    state = KeeperState.DROPPED,
                    action = KeeperAction.HEADSET_ACOUSTIC_RECALL,
                    allowDropLock = false,
                    accrueEffectiveSec = 0,
                    accrueMutedPausedSec = 0,
                    spendTextQuotaSec = 0,
                    reason = "headset_dropped_recall",
                )
            }
            val deskDropWakeReady = cfg.autoReconnectOnSilenceDrop &&
                !input.signals.headsetConnected &&
                input.lastLiveOnlineMs > 0L &&
                dropMs in 8_000L..300_000L &&
                recallCooldownOk
            return LiveTickOutput(
                state = KeeperState.DROPPED,
                action = if (deskDropWakeReady) KeeperAction.WAKE_AND_RECONNECT_OR_ALERT else KeeperAction.NONE,
                allowDropLock = false,
                accrueEffectiveSec = 0,
                accrueMutedPausedSec = 0,
                spendTextQuotaSec = 0,
                reason = if (deskDropWakeReady) "silence_drop_screen_off_wake" else "screen_off_standby",
            )
        }

        // 6. 前台处于自身 App / 大肥鱼 / 代理 App / 系统设置 / 输入法等安全包：只展示状态，绝不弹出锁页或强行拉走
        if (input.isSafeForeground) {
            return LiveTickOutput(
                state = KeeperState.DROPPED,
                action = KeeperAction.NONE,
                allowDropLock = false,
                accrueEffectiveSec = 0,
                accrueMutedPausedSec = 0,
                spendTextQuotaSec = 0,
                reason = "safe_foreground_yield",
            )
        }

        // 6.5. 所有后台实名感知通道均未连通时熔断防瞎锁，绝不盲目弹出锁机页把手机锁成砖
        if (!input.signals.perceptionHealthy) {
            return LiveTickOutput(
                state = KeeperState.DROPPED,
                action = KeeperAction.NONE,
                allowDropLock = false,
                accrueEffectiveSec = 0,
                accrueMutedPausedSec = 0,
                spendTextQuotaSec = 0,
                reason = "perception_channels_offline",
            )
        }

        // 7. 宽限期判断：Gemini 界面停留在文字页说明被静默/超时踢出，8 秒即可尝试无痛直连回 Live
        val dropElapsedMs = if (input.lastLiveOnlineMs > 0L) (input.nowMs - input.lastLiveOnlineMs).coerceAtLeast(0L) else Long.MAX_VALUE
        val inGeminiTextAutoDrop = cfg.autoReconnectOnSilenceDrop &&
            input.signals.inGeminiPkg &&
            dropElapsedMs in 8_000L..300_000L
        val effectiveGraceMs = if (inGeminiTextAutoDrop) minOf(8_000L, cfg.dropGraceSec * 1000L) else cfg.dropGraceSec * 1000L
        if (dropElapsedMs < effectiveGraceMs) {
            return LiveTickOutput(
                state = KeeperState.DROPPED,
                action = KeeperAction.NONE,
                allowDropLock = false,
                accrueEffectiveSec = 0,
                accrueMutedPausedSec = 0,
                spendTextQuotaSec = 0,
                reason = "drop_grace_window",
            )
        }

        // 8. 严控期真实掉线且不在冷却期 -> 静默退回 Gemini 文字页优先直冲 Live（不改剪贴板/不重贴大段文字）；否则走标准拉回或柔和锁屏
        if (input.signals.inGeminiPkg && input.signals.voiceLiveActive) {
            return LiveTickOutput(
                state = KeeperState.DROPPED,
                action = KeeperAction.NONE,
                allowDropLock = false,
                accrueEffectiveSec = 0,
                accrueMutedPausedSec = 0,
                spendTextQuotaSec = 0,
                reason = "in_gemini_awaiting_visual",
            )
        }
        val directReconnectReady = inGeminiTextAutoDrop &&
            (input.lastAutoPullMs <= 0L || (input.nowMs - input.lastAutoPullMs) >= 20_000L)
        val cooldownReady = input.lastAutoPullMs <= 0L || (input.nowMs - input.lastAutoPullMs) >= cfg.autoPullCooldownSec * 1000L
        val action = when {
            directReconnectReady -> KeeperAction.RECONNECT_LIVE_DIRECT
            cooldownReady -> KeeperAction.PULL_LIVE
            cfg.autoDropLockEnabled -> KeeperAction.SHOW_DROP_LOCK
            else -> KeeperAction.NONE
        }
        val reason = when {
            input.signals.voiceOnlyMissingVisual(cfg.checkMode) -> "missing_visual_share_or_camera"
            input.signals.inGeminiPkg -> "dropped_to_gemini_text"
            else -> "live_offline_strict"
        }
        return LiveTickOutput(
            state = KeeperState.DROPPED,
            action = action,
            allowDropLock = cfg.autoDropLockEnabled && !cooldownReady,
            accrueEffectiveSec = 0,
            accrueMutedPausedSec = 0,
            spendTextQuotaSec = 0,
            reason = reason,
        )
    }
}
