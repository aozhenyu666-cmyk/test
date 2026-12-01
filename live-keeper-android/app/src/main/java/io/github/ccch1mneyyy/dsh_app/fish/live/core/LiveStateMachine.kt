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
    HEADSET_ACOUSTIC_RECALL,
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
) {
    val screenShareActive: Boolean
        get() = virtualDisplayActive || screenCastNotifActive || screenShareText

    val cameraLiveActive: Boolean
        get() = (cameraInUse && (micRecording || voicePlayback || uiLiveActive || geminiNotifActive)) ||
            cameraNotifActive

    val voiceLiveActive: Boolean
        get() = (audioInComm && (micRecording || voicePlayback)) ||
            geminiNotifActive ||
            (micRecording && (voicePlayback || cameraInUse || screenShareActive || uiLiveActive || inGeminiPkg)) ||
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

        // 5. 息屏场景：仅当戴耳机意外掉麦时做轻声学召回，避免息屏乱亮屏
        if (!input.signals.screenOn) {
            val recentOnline = input.lastLiveOnlineMs > 0L && (input.nowMs - input.lastLiveOnlineMs) in 15_000L..1_800_000L
            val recallReady = cfg.headsetAcousticRecall &&
                input.signals.headsetConnected &&
                recentOnline &&
                (input.nowMs - input.lastHeadsetRecallMs) >= 45_000L
            return LiveTickOutput(
                state = KeeperState.DROPPED,
                action = if (recallReady) KeeperAction.HEADSET_ACOUSTIC_RECALL else KeeperAction.NONE,
                allowDropLock = false,
                accrueEffectiveSec = 0,
                accrueMutedPausedSec = 0,
                spendTextQuotaSec = 0,
                reason = if (recallReady) "headset_dropped_recall" else "screen_off_standby",
            )
        }

        // 6. 前台处于自身 App / 代理 App / 系统电话等安全包：只展示状态，不弹出锁页阻断用户操作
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

        // 7. 宽限期判断：刚挂断/切换给几秒钟缓冲
        val dropElapsedMs = if (input.lastLiveOnlineMs > 0L) (input.nowMs - input.lastLiveOnlineMs).coerceAtLeast(0L) else Long.MAX_VALUE
        if (dropElapsedMs < cfg.dropGraceSec * 1000L) {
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

        // 8. 严控期真实掉线且不在冷却期 -> 触发自动拉回；否则在允许锁页时显示柔和全屏返回页
        val cooldownReady = input.lastAutoPullMs <= 0L || (input.nowMs - input.lastAutoPullMs) >= cfg.autoPullCooldownSec * 1000L
        val action = when {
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
