package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ArbiterPersistencePolicyTest {
    @Test
    fun roundTripPreservesDecisionAndStrictAcceptanceLock() {
        val original = PersistedArbiterSnapshot(
            decision = ArbiterDecision(
                mode = ArbiterDecision.MODE_ALLOWLIST,
                allow = setOf("md.obsidian", "io.github.ccch1mneyyy.dsh_app.fish"),
                deny = mapOf("tv.danmaku.bili" to "禁止娱乐"),
                needPass = setOf("com.tencent.mm"),
                why = "严格锁保护中",
                unlockHow = "完成本局后解开",
                priority = "P2",
                source = "ARBITER",
                until = 2_000_000L,
                forcePullBack = true,
            ),
            receivedAt = 1_000_000L,
            strictLock = StrictAcceptanceLockState(
                active = true,
                taskTitle = "行测资料分析两篇",
                lockedAt = 1_000_000L,
                until = 5_000_000L,
                allowPackages = setOf("md.obsidian"),
            ),
        )
        val decoded = ArbiterPersistencePolicy.decode(ArbiterPersistencePolicy.encode(original))
        assertEquals(original.receivedAt, decoded.receivedAt)
        assertEquals(original.decision, decoded.decision)
        assertEquals(original.strictLock, decoded.strictLock)
    }

    @Test
    fun failClosedSurvivesEngineCrashPastFreshnessWindowWhenUntilOrStrictLockActive() {
        val base = ArbiterDecision(
            mode = ArbiterDecision.MODE_ALLOWLIST,
            allow = setOf("md.obsidian"),
            why = "主线攻坚中",
            priority = "P2",
            until = 100_000_000L,
        )
        val snap = PersistedArbiterSnapshot(decision = base, receivedAt = 1_000_000L)
        // 30 minutes later (past 10m FRESH_MS) while until is still future -> still enforced Fail-Closed!
        val afterOutage = 1_000_000L + 30 * 60_000L
        val (effective, enforced) = ArbiterPersistencePolicy.resolveEffectiveDecision(snap, afterOutage)
        assertTrue(enforced)
        assertNotNull(effective)
        assertTrue(effective!!.decide("tv.danmaku.bili") { false }.lock)
        assertFalse(effective.decide("md.obsidian") { false }.lock)
    }

    @Test
    fun strictAcceptanceLockOverridesOpenDecisionUntilUnlocked() {
        val open = ArbiterDecision(mode = ArbiterDecision.MODE_OPEN, until = 2_000_000L)
        val snap = PersistedArbiterSnapshot(
            decision = open,
            receivedAt = 1_000_000L,
            strictLock = StrictAcceptanceLockState(
                active = true,
                taskTitle = "申论归纳概括",
                lockedAt = 1_000_000L,
                until = 0L,
                allowPackages = setOf("md.obsidian"),
            ),
        )
        val (effective, enforced) = ArbiterPersistencePolicy.resolveEffectiveDecision(snap, 1_000_000L + 60 * 60_000L)
        assertTrue(enforced)
        assertEquals(ArbiterDecision.MODE_ALLOWLIST, effective!!.mode)
        assertEquals("STRICT_ACCEPTANCE_LOCK", effective.source)
        assertTrue(effective.decide("com.ss.android.ugc.aweme") { false }.lock)
        assertFalse(effective.decide("md.obsidian") { false }.lock)
    }
}
