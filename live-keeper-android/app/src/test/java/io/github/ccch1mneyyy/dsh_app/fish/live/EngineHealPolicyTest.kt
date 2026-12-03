package io.github.ccch1mneyyy.dsh_app.fish.live

import io.github.ccch1mneyyy.dsh_app.fish.live.core.DafeiyuEngineStatus
import io.github.ccch1mneyyy.dsh_app.fish.live.core.EngineHealInput
import io.github.ccch1mneyyy.dsh_app.fish.live.core.EngineHealPolicy
import io.github.ccch1mneyyy.dsh_app.fish.live.core.KeeperState
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveConfig
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class EngineHealPolicyTest {

    private fun baseInput(
        nowWall: Long = 10_000_000L,
        minuteOfDay: Int = 10 * 60,
        config: LiveConfig = LiveConfig(fishEngineAutoHeal = true),
        keeperState: KeeperState = KeeperState.DROPPED,
        screenOn: Boolean = true,
        status: DafeiyuEngineStatus = DafeiyuEngineStatus(
            installed = true,
            targetPkg = "io.github.ccch1mneyyy.dsh_app.fish",
            reachable = true,
            enginePhase = "error",
            engineWanted = true,
        ),
        recent: List<Long> = emptyList(),
    ) = EngineHealInput(
        nowWall = nowWall,
        minuteOfDay = minuteOfDay,
        config = config,
        keeperState = keeperState,
        screenOn = screenOn,
        engineStatus = status,
        recentHealWalls = recent,
    )

    @Test
    fun triggersWhenEngineInErrorOrUnreachable() {
        val errDec = EngineHealPolicy.decide(baseInput())
        assertTrue(errDec.shouldHeal)
        assertEquals("engine_down:error", errDec.reason)

        val unreachDec = EngineHealPolicy.decide(
            baseInput(status = DafeiyuEngineStatus(installed = true, reachable = false, enginePhase = "unreachable")),
        )
        assertTrue(unreachDec.shouldHeal)
        assertEquals("provider_unreachable", unreachDec.reason)
    }

    @Test
    fun skipsWhenRunningOrUserStopped() {
        val runningDec = EngineHealPolicy.decide(
            baseInput(status = DafeiyuEngineStatus(installed = true, reachable = true, enginePhase = "running", engineWanted = true)),
        )
        assertFalse(runningDec.shouldHeal)

        val stoppedDec = EngineHealPolicy.decide(
            baseInput(status = DafeiyuEngineStatus(installed = true, reachable = true, enginePhase = "installed", engineWanted = false)),
        )
        assertFalse(stoppedDec.shouldHeal)
        assertEquals("user_stopped_engine", stoppedDec.reason)
    }

    @Test
    fun neverInterruptsLiveOnlineOrConnecting() {
        assertFalse(EngineHealPolicy.decide(baseInput(keeperState = KeeperState.LIVE_ONLINE)).shouldHeal)
        assertFalse(EngineHealPolicy.decide(baseInput(keeperState = KeeperState.CONNECTING)).shouldHeal)
    }

    @Test
    fun respectsCooldownAndHourlyCap() {
        val coolDec = EngineHealPolicy.decide(
            baseInput(
                nowWall = 10_000_000L,
                config = LiveConfig(fishEngineAutoHeal = true, fishEngineHealCooldownMin = 10),
                recent = listOf(10_000_000L - 3 * 60_000L),
            ),
        )
        assertFalse(coolDec.shouldHeal)
        assertEquals("heal_cooldown", coolDec.reason)

        val capDec = EngineHealPolicy.decide(
            baseInput(
                nowWall = 10_000_000L,
                config = LiveConfig(fishEngineAutoHeal = true, fishEngineHealCooldownMin = 2, fishEngineHealMaxPerHour = 3),
                recent = listOf(10_000_000L - 50 * 60_000L, 10_000_000L - 30 * 60_000L, 10_000_000L - 12 * 60_000L),
            ),
        )
        assertFalse(capDec.shouldHeal)
        assertEquals("hourly_heal_cap", capDec.reason)
    }

    @Test
    fun skipsOutsideActiveScheduleAndScreenOff() {
        assertFalse(EngineHealPolicy.decide(baseInput(minuteOfDay = 2 * 60)).shouldHeal)
        assertFalse(EngineHealPolicy.decide(baseInput(screenOn = false)).shouldHeal)
    }

    @Test
    fun configRoundtripsEngineHealSettings() {
        val cfg = LiveConfig(fishEngineAutoHeal = false, fishEngineHoldSec = 15, fishEngineHealCooldownMin = 12, fishEngineHealMaxPerHour = 4)
        val restored = LiveConfig.fromJson(cfg.toJson())
        assertFalse(restored.fishEngineAutoHeal)
        assertEquals(15, restored.fishEngineHoldSec)
        assertEquals(12, restored.fishEngineHealCooldownMin)
        assertEquals(4, restored.fishEngineHealMaxPerHour)
    }

    @Test
    fun safeDefaultsDisableAutoHealAndCueCapsule() {
        val defaults = LiveConfig()
        assertFalse(defaults.fishEngineAutoHeal)
        assertFalse(defaults.cueCapsuleEnabled)
        val fromEmptyMap = LiveConfig.fromMap(emptyMap<String, Any?>())
        assertFalse(fromEmptyMap.fishEngineAutoHeal)
        assertFalse(fromEmptyMap.cueCapsuleEnabled)
    }
}
