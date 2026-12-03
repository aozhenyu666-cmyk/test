package io.github.ccch1mneyyy.dsh_app.fish.live

import io.github.ccch1mneyyy.dsh_app.fish.live.core.KeeperAction
import io.github.ccch1mneyyy.dsh_app.fish.live.core.KeeperState
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveCheckMode
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveConfig
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveSignalsSnapshot
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveStateMachine
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveTickInput
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LiveStateMachineTest {

    private fun baseInput(
        nowMs: Long = 1_000_000L,
        minuteOfDay: Int = 10 * 60,
        config: LiveConfig = LiveConfig(),
        signals: LiveSignalsSnapshot = LiveSignalsSnapshot(),
        connectingUntilMs: Long = 0L,
        textWindowUntilMs: Long = 0L,
        textQuotaRemainingSec: Int = 0,
        lastLiveOnlineMs: Long = 0L,
        lastAutoPullMs: Long = 0L,
        lastHeadsetRecallMs: Long = 0L,
        automatorRunning: Boolean = false,
        isSafeForeground: Boolean = false,
    ) = LiveTickInput(
        nowMs = nowMs,
        dtSec = 2,
        minuteOfDay = minuteOfDay,
        config = config,
        signals = signals,
        connectingUntilMs = connectingUntilMs,
        textWindowUntilMs = textWindowUntilMs,
        textQuotaRemainingSec = textQuotaRemainingSec,
        lastLiveOnlineMs = lastLiveOnlineMs,
        lastAutoPullMs = lastAutoPullMs,
        lastHeadsetRecallMs = lastHeadsetRecallMs,
        automatorRunning = automatorRunning,
        isSafeForeground = isSafeForeground,
    )

    @Test
    fun connectingWindowAlwaysSuppressesDropLockAndPull() {
        val out = LiveStateMachine.evaluate(
            baseInput(
                nowMs = 10_000L,
                connectingUntilMs = 25_000L,
                signals = LiveSignalsSnapshot(inGeminiPkg = true),
            ),
        )
        assertEquals(KeeperState.CONNECTING, out.state)
        assertEquals(KeeperAction.NONE, out.action)
        assertFalse(out.allowDropLock)
    }

    @Test
    fun liveOnlineAccruesEffectiveSecAndClearsConnecting() {
        val out = LiveStateMachine.evaluate(
            baseInput(
                nowMs = 10_000L,
                connectingUntilMs = 25_000L,
                signals = LiveSignalsSnapshot(audioInComm = true, micRecording = true),
            ),
        )
        assertEquals(KeeperState.LIVE_ONLINE, out.state)
        assertEquals(2, out.accrueEffectiveSec)
        assertEquals(0, out.accrueMutedPausedSec)
        assertTrue(out.clearConnectingWindow)
    }

    @Test
    fun mutedIdleSuspectPausesEffectiveAccrual() {
        val out = LiveStateMachine.evaluate(
            baseInput(
                signals = LiveSignalsSnapshot(geminiNotifActive = true, mutedIdleSuspect = true),
            ),
        )
        assertEquals(KeeperState.LIVE_ONLINE, out.state)
        assertEquals(0, out.accrueEffectiveSec)
        assertEquals(2, out.accrueMutedPausedSec)
    }

    @Test
    fun textQuotaWindowSpendsQuotaAndTriggersPullWhenExhausted() {
        val activeOut = LiveStateMachine.evaluate(
            baseInput(
                nowMs = 10_000L,
                textWindowUntilMs = 60_000L,
                textQuotaRemainingSec = 10,
                signals = LiveSignalsSnapshot(inGeminiPkg = true, screenOn = true),
            ),
        )
        assertEquals(KeeperState.TEXT_QUOTA, activeOut.state)
        assertEquals(2, activeOut.spendTextQuotaSec)
        assertFalse(activeOut.clearTextWindow)

        val exhaustOut = LiveStateMachine.evaluate(
            baseInput(
                nowMs = 10_000L,
                textWindowUntilMs = 60_000L,
                textQuotaRemainingSec = 2,
                signals = LiveSignalsSnapshot(inGeminiPkg = true, screenOn = true),
            ),
        )
        assertEquals(KeeperState.DROPPED, exhaustOut.state)
        assertEquals(KeeperAction.PULL_LIVE, exhaustOut.action)
        assertTrue(exhaustOut.clearTextWindow)
    }

    @Test
    fun headsetScreenOffTriggersAcousticRecallWithoutLock() {
        val out = LiveStateMachine.evaluate(
            baseInput(
                nowMs = 100_000L,
                lastLiveOnlineMs = 70_000L,
                lastHeadsetRecallMs = 10_000L,
                signals = LiveSignalsSnapshot(screenOn = false, headsetConnected = true),
            ),
        )
        assertEquals(KeeperState.DROPPED, out.state)
        assertEquals(KeeperAction.HEADSET_ACOUSTIC_RECALL, out.action)
        assertFalse(out.allowDropLock)
    }

    @Test
    fun droppedDuringCooldownShowsDropLockOutsideSafeForeground() {
        val out = LiveStateMachine.evaluate(
            baseInput(
                nowMs = 100_000L,
                lastLiveOnlineMs = 50_000L,
                lastAutoPullMs = 90_000L,
                signals = LiveSignalsSnapshot(inGeminiPkg = true),
            ),
        )
        assertEquals(KeeperState.DROPPED, out.state)
        assertEquals(KeeperAction.SHOW_DROP_LOCK, out.action)
        assertTrue(out.allowDropLock)
    }

    @Test
    fun visualCheckModeRejectsVoiceOnly() {
        val out = LiveStateMachine.evaluate(
            baseInput(
                nowMs = 100_000L,
                lastLiveOnlineMs = 50_000L,
                config = LiveConfig(checkMode = LiveCheckMode.SCREEN_SHARE_REQUIRED),
                signals = LiveSignalsSnapshot(audioInComm = true, micRecording = true),
            ),
        )
        assertEquals(KeeperState.DROPPED, out.state)
        assertEquals("missing_visual_share_or_camera", out.reason)
        assertEquals(KeeperAction.PULL_LIVE, out.action)
    }

    @Test
    fun dafeiyuHotStandbyYieldsEvenDuringStrictScheduleUntilExpired() {
        val yielding = LiveStateMachine.evaluate(
            baseInput(
                nowMs = 100_000L,
                lastLiveOnlineMs = 50_000L,
                signals = LiveSignalsSnapshot(inGeminiPkg = false),
            ).copy(
                scheduleMode = "LIVE_HOT_STANDBY",
                scheduleModeUntilMs = 200_000L,
                scheduleModeReason = "bonus_rest_10m",
            ),
        )
        assertEquals(KeeperState.OFF_SCHEDULE, yielding.state)
        assertEquals(KeeperAction.NONE, yielding.action)
        assertFalse(yielding.allowDropLock)
        assertEquals("dafeiyu_hot_standby:bonus_rest_10m", yielding.reason)

        val expired = LiveStateMachine.evaluate(
            baseInput(
                nowMs = 200_001L,
                lastLiveOnlineMs = 50_000L,
                signals = LiveSignalsSnapshot(inGeminiPkg = false),
            ).copy(
                scheduleMode = "LIVE_HOT_STANDBY",
                scheduleModeUntilMs = 200_000L,
                scheduleModeReason = "bonus_rest_10m",
            ),
        )
        assertEquals(KeeperState.DROPPED, expired.state)
        assertEquals(KeeperAction.PULL_LIVE, expired.action)
    }

    @Test
    fun dafeiyuTextDeepDiveReturnsTextQuotaWithoutSpendingUserQuota() {
        val out = LiveStateMachine.evaluate(
            baseInput(
                nowMs = 100_000L,
                textQuotaRemainingSec = 180,
                signals = LiveSignalsSnapshot(inGeminiPkg = true, screenOn = true),
            ).copy(
                scheduleMode = "TEXT_DEEP_DIVE",
                scheduleModeUntilMs = 200_000L,
                scheduleModeReason = "gemini_text_deep_dive",
            ),
        )
        assertEquals(KeeperState.TEXT_QUOTA, out.state)
        assertEquals(KeeperAction.NONE, out.action)
        assertEquals(0, out.spendTextQuotaSec)
        assertFalse(out.allowDropLock)
        assertEquals("dafeiyu_text_deep_dive:gemini_text_deep_dive", out.reason)
    }
}
