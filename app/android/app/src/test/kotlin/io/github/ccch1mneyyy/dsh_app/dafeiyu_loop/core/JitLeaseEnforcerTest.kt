package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class JitLeaseEnforcerTest {

    @Test
    fun active_jit_lease_allows_declared_app_and_pulls_back_disallowed_app() {
        val enforcer = JitLeaseEnforcer()
        val now = 1_000_000L
        val decision = ArbiterDecision(
            mode = ArbiterDecision.MODE_ALLOWLIST,
            allow = setOf("com.tencent.mm"),
            why = "步骤仅允许微信",
            priority = "P2.5",
            source = "JIT_POINT_TO_POINT_LEASE",
            until = now + 60_000L,
            forcePullBack = true,
        )
        enforcer.onDecisionUpdated(decision, now)
        assertTrue(enforcer.isWatching(now + 1_000L))

        val okRes = enforcer.evaluateTick("com.tencent.mm", now + 2_000L, neverLock = false, unifiedRelease = false, decision = decision)
        assertEquals(JitLeaseEnforcer.TickAction.NONE, okRes.action)
        assertTrue(okRes.keepWatching)

        val badRes = enforcer.evaluateTick("tv.danmaku.bili", now + 3_000L, neverLock = false, unifiedRelease = false, decision = decision)
        assertEquals(JitLeaseEnforcer.TickAction.PULL_BACK_NOW, badRes.action)
        assertTrue(badRes.keepWatching)
    }

    @Test
    fun expired_lease_triggers_pullback_even_when_user_stays_static_inside_entertainment_app() {
        val enforcer = JitLeaseEnforcer()
        val now = 2_000_000L
        val decision = ArbiterDecision(
            mode = ArbiterDecision.MODE_OPEN,
            why = "奖励放风",
            priority = "P4.4",
            source = "EARNED_REWARD_PASS",
            until = now + 10_000L,
            forcePullBack = true,
        )
        enforcer.onDecisionUpdated(decision, now)

        val during = enforcer.evaluateTick("tv.danmaku.bili", now + 5_000L, neverLock = false, unifiedRelease = false, decision = decision)
        assertEquals(JitLeaseEnforcer.TickAction.NONE, during.action)
        assertTrue(during.keepWatching)

        val expired = enforcer.evaluateTick("tv.danmaku.bili", now + 10_500L, neverLock = false, unifiedRelease = false, decision = decision)
        assertEquals(JitLeaseEnforcer.TickAction.EXPIRED_PULL_BACK, expired.action)
        assertFalse(expired.keepWatching)
        assertFalse(enforcer.isWatching(now + 11_000L))
    }

    @Test
    fun brick_baseline_pulls_back_static_foreground_and_respects_never_lock() {
        val enforcer = JitLeaseEnforcer()
        val now = 3_000_000L
        val brick = ArbiterDecision(
            mode = ArbiterDecision.MODE_ALLOWLIST,
            allow = setOf("io.github.ccch1mneyyy.dsh_app.fish"),
            why = "默认近变砖底态",
            priority = "P4.5",
            source = "INVINCIBLE_BRICK_BASELINE",
            until = 0L,
            forcePullBack = true,
        )
        enforcer.onDecisionUpdated(brick, now)

        val safe = enforcer.evaluateTick("com.android.phone", now + 100L, neverLock = true, unifiedRelease = false, decision = brick)
        assertEquals(JitLeaseEnforcer.TickAction.NONE, safe.action)

        val pull = enforcer.evaluateTick("com.ss.android.ugc.aweme", now + 200L, neverLock = false, unifiedRelease = false, decision = brick)
        assertEquals(JitLeaseEnforcer.TickAction.PULL_BACK_NOW, pull.action)
    }
}
