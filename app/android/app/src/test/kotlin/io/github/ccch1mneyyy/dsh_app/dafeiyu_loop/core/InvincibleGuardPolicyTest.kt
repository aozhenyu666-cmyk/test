package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class InvincibleGuardPolicyTest {
    private val t0 = 1_760_000_000_000L

    @Test
    fun `armInvincible clamps delay minutes and clears pending requests`() {
        val initial = InvincibleGuardPolicy.State(
            pendingUnlockId = "old",
            pendingUnlockTarget = "invincible_off",
        )
        val armed = InvincibleGuardPolicy.armInvincible(initial, delayMinutes = 2, now = t0)
        assertTrue(armed.invincibleEnabled)
        assertEquals(InvincibleGuardPolicy.MIN_DELAY_MINUTES, armed.delayUnlockMinutes)
        assertNull(armed.pendingUnlockId)

        val clampedMax = InvincibleGuardPolicy.armInvincible(initial, delayMinutes = 9999, now = t0)
        assertEquals(InvincibleGuardPolicy.MAX_DELAY_MINUTES, clampedMax.delayUnlockMinutes)
    }

    @Test
    fun `requestDelayedUnlock validates target, reason length, and exact challenge phrase`() {
        val armed = InvincibleGuardPolicy.armInvincible(InvincibleGuardPolicy.State(), 15, t0)

        val badTarget = InvincibleGuardPolicy.requestDelayedUnlock(
            armed,
            target = "unknown",
            reason = "我要临时关闭一下测试",
            phrase = InvincibleGuardPolicy.DEFAULT_CHALLENGE_PHRASE,
            now = t0,
        )
        assertFalse(badTarget.ok)
        assertEquals("invalid_target", badTarget.error)

        val shortReason = InvincibleGuardPolicy.requestDelayedUnlock(
            armed,
            target = "invincible_off",
            reason = "想玩",
            phrase = InvincibleGuardPolicy.DEFAULT_CHALLENGE_PHRASE,
            now = t0,
        )
        assertFalse(shortReason.ok)
        assertEquals("reason_too_short", shortReason.error)

        val badPhrase = InvincibleGuardPolicy.requestDelayedUnlock(
            armed,
            target = "invincible_off",
            reason = "必须处理一个系统设置兼容问题",
            phrase = "随便填的口令",
            now = t0,
        )
        assertFalse(badPhrase.ok)
        assertEquals("challenge_mismatch", badPhrase.error)

        val ok = InvincibleGuardPolicy.requestDelayedUnlock(
            armed,
            target = "invincible_off",
            reason = "需要临时调试手机系统无障碍开关",
            phrase = InvincibleGuardPolicy.DEFAULT_CHALLENGE_PHRASE,
            now = t0,
        )
        assertTrue(ok.ok)
        assertEquals(t0 + 15 * 60_000L, ok.state.pendingUnlockReadyAtMs)
        assertEquals(t0 + 15 * 60_000L + InvincibleGuardPolicy.CLAIM_WINDOW_MS, ok.state.pendingUnlockExpiresAtMs)
    }

    @Test
    fun `delayed unlock blocks before maturity, expires after window, and consumes when ready`() {
        val armed = InvincibleGuardPolicy.armInvincible(InvincibleGuardPolicy.State(), 10, t0)
        val pending = InvincibleGuardPolicy.requestDelayedUnlock(
            armed,
            target = "invincible_off",
            reason = "需要外出办理实名证件业务",
            phrase = InvincibleGuardPolicy.DEFAULT_CHALLENGE_PHRASE,
            now = t0,
        ).state

        val tooEarly = InvincibleGuardPolicy.consumeMaturedUnlock(pending, "invincible_off", t0 + 9 * 60_000L)
        assertFalse(tooEarly.ok)
        assertEquals("not_ready", tooEarly.error)
        assertTrue(tooEarly.state.invincibleEnabled)

        val wrongTarget = InvincibleGuardPolicy.consumeMaturedUnlock(pending, "shadow_on", t0 + 11 * 60_000L)
        assertFalse(wrongTarget.ok)

        val matured = InvincibleGuardPolicy.consumeMaturedUnlock(pending, "invincible_off", t0 + 11 * 60_000L)
        assertTrue(matured.ok)
        assertFalse(matured.state.invincibleEnabled)
        assertNull(matured.state.pendingUnlockId)

        val expired = InvincibleGuardPolicy.consumeMaturedUnlock(
            pending,
            "invincible_off",
            t0 + 10 * 60_000L + InvincibleGuardPolicy.CLAIM_WINDOW_MS + 1_000L,
        )
        assertFalse(expired.ok)
        assertEquals("ticket_expired", expired.error)
        assertNull(expired.state.pendingUnlockId)
        assertTrue(expired.state.invincibleEnabled)
    }

    @Test
    fun `cancelDelayedUnlock clears pending ticket while keeping shield armed`() {
        val armed = InvincibleGuardPolicy.armInvincible(InvincibleGuardPolicy.State(), 15, t0)
        val pending = InvincibleGuardPolicy.requestDelayedUnlock(
            armed,
            target = "shadow_on",
            reason = "我想看看影子模式提示记录",
            phrase = InvincibleGuardPolicy.DEFAULT_CHALLENGE_PHRASE,
            now = t0,
        ).state
        val cancelled = InvincibleGuardPolicy.cancelDelayedUnlock(pending)
        assertTrue(cancelled.invincibleEnabled)
        assertNull(cancelled.pendingUnlockId)
    }

    @Test
    fun `onClockSkewDetected resets cooldown timer and increments penalty count`() {
        val armed = InvincibleGuardPolicy.armInvincible(InvincibleGuardPolicy.State(), 15, t0)
        val pending = InvincibleGuardPolicy.requestDelayedUnlock(
            armed,
            target = "invincible_off",
            reason = "尝试测试系统时间篡改检测机制",
            phrase = InvincibleGuardPolicy.DEFAULT_CHALLENGE_PHRASE,
            now = t0,
        ).state
        val jumpWall = t0 + 20 * 60_000L
        val penalized = InvincibleGuardPolicy.onClockSkewDetected(
            pending,
            wallDeltaMs = 20 * 60_000L,
            elapsedDeltaMs = 5_000L,
            now = jumpWall,
        )
        assertEquals(1, penalized.clockSkewPenalties)
        assertEquals(jumpWall + 15 * 60_000L, penalized.pendingUnlockReadyAtMs)
    }
}
