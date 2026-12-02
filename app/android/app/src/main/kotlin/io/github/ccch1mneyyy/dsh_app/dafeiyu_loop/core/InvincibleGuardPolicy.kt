package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core

/**
 * Pure JVM-testable state machine unifying:
 * 1. Mindful Invincible Mode (unbypassable strict guard lock),
 * 2. Blocker-App delayed-unlock cooldown & challenge-phrase gate,
 * 3. Monotonic clock-skew detection against manual system-time tampering.
 */
object InvincibleGuardPolicy {
    const val DEFAULT_CHALLENGE_PHRASE = "我确认放弃当前护盾并承担后果"
    const val MIN_DELAY_MINUTES = 5
    const val MAX_DELAY_MINUTES = 1440
    const val CLAIM_WINDOW_MS = 10 * 60_000L
    const val CLOCK_SKEW_TOLERANCE_MS = 120_000L

    val VALID_TARGETS = setOf("invincible_off", "shadow_on", "relax_policy")

    data class State(
        val invincibleEnabled: Boolean = false,
        val delayUnlockMinutes: Int = 15,
        val challengePhrase: String = DEFAULT_CHALLENGE_PHRASE,
        val pendingUnlockId: String? = null,
        val pendingUnlockTarget: String? = null,
        val pendingUnlockReason: String = "",
        val pendingUnlockRequestedAtMs: Long = 0L,
        val pendingUnlockReadyAtMs: Long = 0L,
        val pendingUnlockExpiresAtMs: Long = 0L,
        val clockSkewPenalties: Int = 0,
        val strictScheduleEnabled: Boolean = false,
        val strictScheduleStartMin: Int = 8 * 60 + 30,
        val strictScheduleEndMin: Int = 12 * 60,
        val tamperStreak: Int = 0,
        val lastTamperAtMs: Long = 0L,
    )

    data class ModifyDecision(
        val allowed: Boolean,
        val remainingSec: Long = 0L,
        val reason: String = "",
    )

    data class TransitionResult(
        val ok: Boolean,
        val state: State,
        val error: String = "",
        val message: String = "",
    )

    fun armInvincible(state: State, delayMinutes: Int, now: Long): State {
        val clamped = delayMinutes.coerceIn(MIN_DELAY_MINUTES, MAX_DELAY_MINUTES)
        return state.copy(
            invincibleEnabled = true,
            delayUnlockMinutes = clamped,
            pendingUnlockId = null,
            pendingUnlockTarget = null,
            pendingUnlockReason = "",
            pendingUnlockRequestedAtMs = 0L,
            pendingUnlockReadyAtMs = 0L,
            pendingUnlockExpiresAtMs = 0L,
        )
    }

    fun canModifyRestrictedSetting(state: State, target: String, now: Long): ModifyDecision {
        if (!state.invincibleEnabled) {
            return ModifyDecision(allowed = true)
        }
        val cleanTarget = target.trim()
        if (state.pendingUnlockId.isNullOrBlank() || state.pendingUnlockTarget != cleanTarget) {
            return ModifyDecision(
                allowed = false,
                remainingSec = state.delayUnlockMinutes.toLong() * 60L,
                reason = "Invincible 不可绕过硬锁生效中，请先发起 ${state.delayUnlockMinutes} 分钟延迟解锁申请",
            )
        }
        if (now < state.pendingUnlockReadyAtMs) {
            val remSec = ((state.pendingUnlockReadyAtMs - now + 999L) / 1_000L).coerceAtLeast(1L)
            return ModifyDecision(
                allowed = false,
                remainingSec = remSec,
                reason = "延迟冷却中，还需等待 ${remSec}s 才可生效",
            )
        }
        if (now > state.pendingUnlockExpiresAtMs) {
            return ModifyDecision(
                allowed = false,
                remainingSec = 0L,
                reason = "解锁窗口已过期（超过 10 分钟未确认），请重新申请冷却",
            )
        }
        return ModifyDecision(allowed = true, remainingSec = 0L)
    }

    fun requestDelayedUnlock(
        state: State,
        target: String,
        reason: String,
        phrase: String,
        now: Long,
        minuteOfDay: Int = -1,
    ): TransitionResult {
        val cleanTarget = target.trim()
        if (cleanTarget !in VALID_TARGETS) {
            return TransitionResult(ok = false, state = state, error = "invalid_target")
        }
        if (minuteOfDay >= 0 && state.invincibleEnabled && isInStrictSchedule(state, minuteOfDay)) {
            return TransitionResult(
                ok = false,
                state = state,
                error = "strict_schedule_locked",
                message = "当前处于定时不可取消硬锁窗内，期间禁止发起延迟解锁",
            )
        }
        val cleanReason = reason.trim()
        if (cleanReason.length < 6) {
            return TransitionResult(
                ok = false,
                state = state,
                error = "reason_too_short",
                message = "请写至少 6 个字的真实理由",
            )
        }
        if (phrase.trim() != state.challengePhrase.trim()) {
            return TransitionResult(
                ok = false,
                state = state,
                error = "challenge_mismatch",
                message = "承诺口令不匹配，请准确输入：${state.challengePhrase}",
            )
        }
        val delayMs = state.delayUnlockMinutes.coerceIn(MIN_DELAY_MINUTES, MAX_DELAY_MINUTES).toLong() * 60_000L
        val readyAt = now + delayMs
        val expiresAt = readyAt + CLAIM_WINDOW_MS
        val id = "du-$cleanTarget-$now"
        val next = state.copy(
            pendingUnlockId = id,
            pendingUnlockTarget = cleanTarget,
            pendingUnlockReason = cleanReason.take(120),
            pendingUnlockRequestedAtMs = now,
            pendingUnlockReadyAtMs = readyAt,
            pendingUnlockExpiresAtMs = expiresAt,
        )
        return TransitionResult(
            ok = true,
            state = next,
            message = "已提交延迟解锁申请，将在 ${state.delayUnlockMinutes} 分钟冷却期结束后开放确认",
        )
    }

    fun cancelDelayedUnlock(state: State): State = state.copy(
        pendingUnlockId = null,
        pendingUnlockTarget = null,
        pendingUnlockReason = "",
        pendingUnlockRequestedAtMs = 0L,
        pendingUnlockReadyAtMs = 0L,
        pendingUnlockExpiresAtMs = 0L,
    )

    fun consumeMaturedUnlock(state: State, target: String, now: Long): TransitionResult {
        val cleanTarget = target.trim()
        val check = canModifyRestrictedSetting(state, cleanTarget, now)
        if (!check.allowed) {
            val cleaned = if (
                state.pendingUnlockTarget == cleanTarget &&
                state.pendingUnlockExpiresAtMs > 0L &&
                now > state.pendingUnlockExpiresAtMs
            ) {
                cancelDelayedUnlock(state)
            } else {
                state
            }
            return TransitionResult(
                ok = false,
                state = cleaned,
                error = if (now > state.pendingUnlockExpiresAtMs && state.pendingUnlockExpiresAtMs > 0L) {
                    "ticket_expired"
                } else {
                    "not_ready"
                },
                message = check.reason,
            )
        }
        val base = cancelDelayedUnlock(state)
        val next = if (cleanTarget == "invincible_off") {
            base.copy(invincibleEnabled = false)
        } else {
            base
        }
        return TransitionResult(
            ok = true,
            state = next,
            message = if (cleanTarget == "invincible_off") {
                "冷却期已满，已关闭 Invincible 不可绕过硬锁"
            } else {
                "冷却期已满，本次变更通道已放行"
            },
        )
    }

    fun onClockSkewDetected(
        state: State,
        wallDeltaMs: Long,
        elapsedDeltaMs: Long,
        now: Long,
    ): State {
        if (state.pendingUnlockId.isNullOrBlank()) return state
        if (wallDeltaMs - elapsedDeltaMs <= CLOCK_SKEW_TOLERANCE_MS) return state
        val delayMs = state.delayUnlockMinutes.coerceIn(MIN_DELAY_MINUTES, MAX_DELAY_MINUTES).toLong() * 60_000L
        val resetReadyAt = now + delayMs
        return state.copy(
            pendingUnlockRequestedAtMs = now,
            pendingUnlockReadyAtMs = resetReadyAt,
            pendingUnlockExpiresAtMs = resetReadyAt + CLAIM_WINDOW_MS,
            clockSkewPenalties = state.clockSkewPenalties + 1,
        )
    }

    fun isInStrictSchedule(state: State, minuteOfDay: Int): Boolean {
        if (!state.strictScheduleEnabled) return false
        val start = state.strictScheduleStartMin.coerceIn(0, 1439)
        val end = state.strictScheduleEndMin.coerceIn(0, 1439)
        if (start == end) return false
        val m = minuteOfDay.coerceIn(0, 1439)
        return if (start < end) {
            m in start until end
        } else {
            m >= start || m < end
        }
    }

    fun setStrictSchedule(
        state: State,
        enabled: Boolean,
        startMin: Int,
        endMin: Int,
        minuteOfDay: Int,
    ): TransitionResult {
        if (!enabled && state.invincibleEnabled && isInStrictSchedule(state, minuteOfDay)) {
            return TransitionResult(
                ok = false,
                state = state,
                error = "inside_strict_schedule",
                message = "当前正处于不可取消定时硬锁窗内，期间禁止关闭或缩短窗口",
            )
        }
        val nextStart = startMin.coerceIn(0, 1439)
        val nextEnd = endMin.coerceIn(0, 1439)
        val next = state.copy(
            strictScheduleEnabled = enabled,
            strictScheduleStartMin = nextStart,
            strictScheduleEndMin = nextEnd,
        )
        return TransitionResult(
            ok = true,
            state = next,
            message = if (enabled) "已开启定时不可取消硬锁窗（窗内禁发起延迟解锁）" else "已关闭定时硬锁窗",
        )
    }

    fun recordTamperAttempt(
        state: State,
        now: Long,
        windowMs: Long = 5 * 60_000L,
    ): Pair<State, Boolean> {
        val withinWindow = state.lastTamperAtMs > 0L && (now - state.lastTamperAtMs) <= windowMs
        val nextStreak = if (withinWindow) state.tamperStreak + 1 else 1
        val next = state.copy(tamperStreak = nextStreak, lastTamperAtMs = now)
        return next to (nextStreak >= 2)
    }
}
