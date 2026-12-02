package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.proactive

import android.content.Context
import android.os.SystemClock
import io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core.BeijingClock
import io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core.InvincibleGuardPolicy
import java.time.Instant

/**
 * Persistent store for [InvincibleGuardPolicy.State] backed by SharedPreferences and monotonic
 * [SystemClock.elapsedRealtime] anchors so manual system-clock jumps reset cooldown instead of
 * bypassing it.
 */
object InvincibleGuardStore {
    private const val PREFS = "dsh_invincible_guard"
    private const val KEY_ENABLED = "invincible_enabled"
    private const val KEY_DELAY_MIN = "delay_unlock_min"
    private const val KEY_CHALLENGE = "challenge_phrase"
    private const val KEY_PENDING_ID = "pending_id"
    private const val KEY_PENDING_TARGET = "pending_target"
    private const val KEY_PENDING_REASON = "pending_reason"
    private const val KEY_PENDING_REQ_AT = "pending_req_at"
    private const val KEY_PENDING_READY_AT = "pending_ready_at"
    private const val KEY_PENDING_EXPIRES_AT = "pending_expires_at"
    private const val KEY_SKEW_PENALTIES = "clock_skew_penalties"
    private const val KEY_ANCHOR_WALL = "anchor_wall_ms"
    private const val KEY_ANCHOR_ELAPSED = "anchor_elapsed_ms"
    private const val KEY_READY_ELAPSED = "ready_elapsed_ms"
    private const val KEY_STRICT_SCHED_EN = "strict_schedule_enabled"
    private const val KEY_STRICT_SCHED_START = "strict_schedule_start_min"
    private const val KEY_STRICT_SCHED_END = "strict_schedule_end_min"
    private const val KEY_TAMPER_STREAK = "tamper_streak"
    private const val KEY_LAST_TAMPER_AT = "last_tamper_at_ms"

    private val lock = Any()

    private fun beijingMinuteOfDay(nowMs: Long): Int {
        val z = Instant.ofEpochMilli(nowMs).atZone(BeijingClock.ZONE)
        return z.hour * 60 + z.minute
    }

    private fun prefs(ctx: Context) = ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun readStateLocked(ctx: Context): InvincibleGuardPolicy.State {
        val p = prefs(ctx)
        return InvincibleGuardPolicy.State(
            invincibleEnabled = p.getBoolean(KEY_ENABLED, false),
            delayUnlockMinutes = p.getInt(KEY_DELAY_MIN, 15).coerceIn(
                InvincibleGuardPolicy.MIN_DELAY_MINUTES,
                InvincibleGuardPolicy.MAX_DELAY_MINUTES,
            ),
            challengePhrase = p.getString(KEY_CHALLENGE, null)?.takeIf { it.isNotBlank() }
                ?: InvincibleGuardPolicy.DEFAULT_CHALLENGE_PHRASE,
            pendingUnlockId = p.getString(KEY_PENDING_ID, null),
            pendingUnlockTarget = p.getString(KEY_PENDING_TARGET, null),
            pendingUnlockReason = p.getString(KEY_PENDING_REASON, null).orEmpty(),
            pendingUnlockRequestedAtMs = p.getLong(KEY_PENDING_REQ_AT, 0L),
            pendingUnlockReadyAtMs = p.getLong(KEY_PENDING_READY_AT, 0L),
            pendingUnlockExpiresAtMs = p.getLong(KEY_PENDING_EXPIRES_AT, 0L),
            clockSkewPenalties = p.getInt(KEY_SKEW_PENALTIES, 0),
            strictScheduleEnabled = p.getBoolean(KEY_STRICT_SCHED_EN, false),
            strictScheduleStartMin = p.getInt(KEY_STRICT_SCHED_START, 8 * 60 + 30).coerceIn(0, 1439),
            strictScheduleEndMin = p.getInt(KEY_STRICT_SCHED_END, 12 * 60).coerceIn(0, 1439),
            tamperStreak = p.getInt(KEY_TAMPER_STREAK, 0).coerceAtLeast(0),
            lastTamperAtMs = p.getLong(KEY_LAST_TAMPER_AT, 0L),
        )
    }

    private fun writeStateLocked(ctx: Context, state: InvincibleGuardPolicy.State, elapsedNow: Long) {
        val wallNow = System.currentTimeMillis()
        val delayMs = (state.pendingUnlockReadyAtMs - state.pendingUnlockRequestedAtMs).coerceAtLeast(0L)
        prefs(ctx).edit()
            .putBoolean(KEY_ENABLED, state.invincibleEnabled)
            .putInt(KEY_DELAY_MIN, state.delayUnlockMinutes)
            .putString(KEY_CHALLENGE, state.challengePhrase)
            .putString(KEY_PENDING_ID, state.pendingUnlockId)
            .putString(KEY_PENDING_TARGET, state.pendingUnlockTarget)
            .putString(KEY_PENDING_REASON, state.pendingUnlockReason)
            .putLong(KEY_PENDING_REQ_AT, state.pendingUnlockRequestedAtMs)
            .putLong(KEY_PENDING_READY_AT, state.pendingUnlockReadyAtMs)
            .putLong(KEY_PENDING_EXPIRES_AT, state.pendingUnlockExpiresAtMs)
            .putInt(KEY_SKEW_PENALTIES, state.clockSkewPenalties)
            .putBoolean(KEY_STRICT_SCHED_EN, state.strictScheduleEnabled)
            .putInt(KEY_STRICT_SCHED_START, state.strictScheduleStartMin)
            .putInt(KEY_STRICT_SCHED_END, state.strictScheduleEndMin)
            .putInt(KEY_TAMPER_STREAK, state.tamperStreak)
            .putLong(KEY_LAST_TAMPER_AT, state.lastTamperAtMs)
            .putLong(KEY_ANCHOR_WALL, wallNow)
            .putLong(KEY_ANCHOR_ELAPSED, elapsedNow)
            .putLong(KEY_READY_ELAPSED, if (state.pendingUnlockId.isNullOrBlank()) 0L else elapsedNow + delayMs)
            .apply()
    }

    private fun refreshWithClockCheckLocked(ctx: Context, wallNow: Long, elapsedNow: Long): InvincibleGuardPolicy.State {
        var state = readStateLocked(ctx)
        if (!state.pendingUnlockId.isNullOrBlank()) {
            val p = prefs(ctx)
            val anchorWall = p.getLong(KEY_ANCHOR_WALL, 0L)
            val anchorElapsed = p.getLong(KEY_ANCHOR_ELAPSED, 0L)
            if (anchorWall > 0L && anchorElapsed > 0L && elapsedNow >= anchorElapsed) {
                val wallDelta = wallNow - anchorWall
                val elapsedDelta = elapsedNow - anchorElapsed
                val checked = InvincibleGuardPolicy.onClockSkewDetected(state, wallDelta, elapsedDelta, wallNow)
                if (checked != state) {
                    state = checked
                    writeStateLocked(ctx, state, elapsedNow)
                }
            }
        }
        return state
    }

    fun isInvincibleActive(ctx: Context): Boolean = synchronized(lock) {
        readStateLocked(ctx).invincibleEnabled
    }

    fun isShadowChangeBlocked(ctx: Context): Boolean = synchronized(lock) {
        val now = System.currentTimeMillis()
        val elapsed = SystemClock.elapsedRealtime()
        val state = refreshWithClockCheckLocked(ctx, now, elapsed)
        !InvincibleGuardPolicy.canModifyRestrictedSetting(state, "shadow_on", now).allowed
    }

    fun arm(ctx: Context, delayMinutes: Int): Map<String, Any?> = synchronized(lock) {
        val now = System.currentTimeMillis()
        val elapsed = SystemClock.elapsedRealtime()
        val current = refreshWithClockCheckLocked(ctx, now, elapsed)
        val next = InvincibleGuardPolicy.armInvincible(current, delayMinutes, now)
        writeStateLocked(ctx, next, elapsed)
        statusMapLocked(ctx, next, now, elapsed)
    }

    fun requestDelayedUnlock(ctx: Context, target: String, reason: String, phrase: String): Map<String, Any?> =
        synchronized(lock) {
            val now = System.currentTimeMillis()
            val elapsed = SystemClock.elapsedRealtime()
            val current = refreshWithClockCheckLocked(ctx, now, elapsed)
            val res = InvincibleGuardPolicy.requestDelayedUnlock(
                current,
                target,
                reason,
                phrase,
                now,
                minuteOfDay = beijingMinuteOfDay(now),
            )
            if (res.ok) {
                writeStateLocked(ctx, res.state, elapsed)
            }
            val map = statusMapLocked(ctx, res.state, now, elapsed).toMutableMap()
            map["ok"] = res.ok
            if (res.error.isNotEmpty()) map["error"] = res.error
            if (res.message.isNotEmpty()) map["message"] = res.message
            map
        }

    fun setStrictSchedule(ctx: Context, enabled: Boolean, startMin: Int, endMin: Int): Map<String, Any?> =
        synchronized(lock) {
            val now = System.currentTimeMillis()
            val elapsed = SystemClock.elapsedRealtime()
            val current = refreshWithClockCheckLocked(ctx, now, elapsed)
            val res = InvincibleGuardPolicy.setStrictSchedule(
                current,
                enabled = enabled,
                startMin = startMin,
                endMin = endMin,
                minuteOfDay = beijingMinuteOfDay(now),
            )
            if (res.ok) {
                writeStateLocked(ctx, res.state, elapsed)
            }
            val map = statusMapLocked(ctx, res.state, now, elapsed).toMutableMap()
            map["ok"] = res.ok
            if (res.error.isNotEmpty()) map["error"] = res.error
            if (res.message.isNotEmpty()) map["message"] = res.message
            map
        }

    fun recordTamperAndCheckLockNow(ctx: Context): Boolean = synchronized(lock) {
        val now = System.currentTimeMillis()
        val elapsed = SystemClock.elapsedRealtime()
        val current = refreshWithClockCheckLocked(ctx, now, elapsed)
        val (next, shouldLockNow) = InvincibleGuardPolicy.recordTamperAttempt(current, now)
        writeStateLocked(ctx, next, elapsed)
        shouldLockNow
    }

    fun cancelDelayedUnlock(ctx: Context): Map<String, Any?> = synchronized(lock) {
        val now = System.currentTimeMillis()
        val elapsed = SystemClock.elapsedRealtime()
        val current = refreshWithClockCheckLocked(ctx, now, elapsed)
        val next = InvincibleGuardPolicy.cancelDelayedUnlock(current)
        writeStateLocked(ctx, next, elapsed)
        val map = statusMapLocked(ctx, next, now, elapsed).toMutableMap()
        map["ok"] = true
        map["message"] = "已撤销延迟解锁申请，继续维持护盾"
        map
    }

    fun consumeDelayedUnlock(ctx: Context, target: String): Map<String, Any?> = synchronized(lock) {
        val now = System.currentTimeMillis()
        val elapsed = SystemClock.elapsedRealtime()
        val current = refreshWithClockCheckLocked(ctx, now, elapsed)
        val res = InvincibleGuardPolicy.consumeMaturedUnlock(current, target, now)
        writeStateLocked(ctx, res.state, elapsed)
        if (res.ok && target.trim() == "shadow_on") {
            LockSafety.setShadowUnchecked(ctx, true)
        }
        val map = statusMapLocked(ctx, res.state, now, elapsed).toMutableMap()
        map["ok"] = res.ok
        if (res.error.isNotEmpty()) map["error"] = res.error
        if (res.message.isNotEmpty()) map["message"] = res.message
        map
    }

    fun statusMap(ctx: Context): Map<String, Any?> = synchronized(lock) {
        val now = System.currentTimeMillis()
        val elapsed = SystemClock.elapsedRealtime()
        val state = refreshWithClockCheckLocked(ctx, now, elapsed)
        statusMapLocked(ctx, state, now, elapsed)
    }

    private fun statusMapLocked(
        ctx: Context,
        state: InvincibleGuardPolicy.State,
        now: Long,
        elapsed: Long,
    ): Map<String, Any?> {
        val ready = !state.pendingUnlockId.isNullOrBlank() &&
            now >= state.pendingUnlockReadyAtMs &&
            now <= state.pendingUnlockExpiresAtMs
        val remSec = if (!state.pendingUnlockId.isNullOrBlank() && now < state.pendingUnlockReadyAtMs) {
            ((state.pendingUnlockReadyAtMs - now + 999L) / 1_000L).coerceAtLeast(0L)
        } else {
            0L
        }
        return linkedMapOf(
            "ok" to true,
            "invincibleEnabled" to state.invincibleEnabled,
            "delayUnlockMinutes" to state.delayUnlockMinutes,
            "challengePhrase" to state.challengePhrase,
            "deviceAdminActive" to DafeiyuDeviceAdminReceiver.isAdminActive(ctx),
            "pendingUnlockId" to state.pendingUnlockId,
            "pendingUnlockTarget" to state.pendingUnlockTarget,
            "pendingUnlockReason" to state.pendingUnlockReason,
            "pendingUnlockRequestedAtMs" to state.pendingUnlockRequestedAtMs,
            "pendingUnlockReadyAtMs" to state.pendingUnlockReadyAtMs,
            "pendingUnlockExpiresAtMs" to state.pendingUnlockExpiresAtMs,
            "pendingReady" to ready,
            "pendingRemainingSec" to remSec,
            "clockSkewPenalties" to state.clockSkewPenalties,
            "strictScheduleEnabled" to state.strictScheduleEnabled,
            "strictScheduleStartMin" to state.strictScheduleStartMin,
            "strictScheduleEndMin" to state.strictScheduleEndMin,
            "strictScheduleActiveNow" to (state.invincibleEnabled && InvincibleGuardPolicy.isInStrictSchedule(state, beijingMinuteOfDay(now))),
            "tamperStreak" to state.tamperStreak,
            "shortVideoGuard" to ShortVideoGuard.statusMap(ctx),
            "elapsedNow" to elapsed,
        )
    }
}
