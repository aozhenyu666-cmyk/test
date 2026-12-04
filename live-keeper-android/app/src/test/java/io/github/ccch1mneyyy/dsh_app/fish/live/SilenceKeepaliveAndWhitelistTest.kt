package io.github.ccch1mneyyy.dsh_app.fish.live

import io.github.ccch1mneyyy.dsh_app.fish.live.core.GeminiNodeMatcher
import io.github.ccch1mneyyy.dsh_app.fish.live.core.KeeperAction
import io.github.ccch1mneyyy.dsh_app.fish.live.core.KeeperState
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveConfig
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveSignalsSnapshot
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveStateMachine
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveTickInput
import io.github.ccch1mneyyy.dsh_app.fish.live.core.SafeForegroundPolicy
import io.github.ccch1mneyyy.dsh_app.fish.live.core.SilenceHeartbeatAction
import io.github.ccch1mneyyy.dsh_app.fish.live.core.SilenceKeepalivePolicy
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SilenceKeepaliveAndWhitelistTest {

    @Test
    fun safeForegroundProtectsYumaoliveDafeiyuProxySettingsAndIme() {
        assertTrue(
            SafeForegroundPolicy.isSafeForeground(
                frontPackage = "",
                ownUiResumed = true,
            ),
        )
        assertTrue(SafeForegroundPolicy.isSafeForeground(frontPackage = "io.github.ccch1mneyyy.dsh_app.fish.live"))
        assertTrue(SafeForegroundPolicy.isSafeForeground(frontPackage = "io.github.ccch1mneyyy.dsh_app.fish"))
        assertTrue(SafeForegroundPolicy.isSafeForeground(frontPackage = "io.github.ccch1mneyyy.dsh_app"))
        assertTrue(SafeForegroundPolicy.isSafeForeground(frontPackage = "moe.nb4a"))
        assertTrue(SafeForegroundPolicy.isSafeForeground(frontPackage = "com.android.settings"))
        assertTrue(SafeForegroundPolicy.isSafeForeground(frontPackage = "com.bbk.launcher2"))
        assertTrue(SafeForegroundPolicy.isSafeForeground(frontPackage = "com.sohu.inputmethod.sogou"))
        assertTrue(
            SafeForegroundPolicy.isSafeForeground(
                frontPackage = "md.obsidian",
                extraWhitelist = listOf("md.obsidian"),
            ),
        )

        assertFalse(SafeForegroundPolicy.isSafeForeground(frontPackage = "tv.danmaku.bili"))
        assertFalse(SafeForegroundPolicy.isSafeForeground(frontPackage = "com.ss.android.ugc.aweme"))
    }

    @Test
    fun safeForegroundPreventsDropLockAndAutoPullWhenConfiguringApp() {
        val out = LiveStateMachine.evaluate(
            LiveTickInput(
                nowMs = 200_000L,
                dtSec = 2,
                minuteOfDay = 10 * 60,
                config = LiveConfig(dropGraceSec = 5),
                signals = LiveSignalsSnapshot(
                    frontPackage = "io.github.ccch1mneyyy.dsh_app.fish.live",
                    screenOn = true,
                ),
                connectingUntilMs = 0L,
                textWindowUntilMs = 0L,
                textQuotaRemainingSec = 0,
                lastLiveOnlineMs = 150_000L,
                lastAutoPullMs = 0L,
                lastHeadsetRecallMs = 0L,
                automatorRunning = false,
                isSafeForeground = SafeForegroundPolicy.isSafeForeground(
                    frontPackage = "io.github.ccch1mneyyy.dsh_app.fish.live",
                    ownUiResumed = true,
                ),
            ),
        )
        assertEquals(KeeperState.DROPPED, out.state)
        assertEquals(KeeperAction.NONE, out.action)
        assertFalse(out.allowDropLock)
        assertEquals("safe_foreground_yield", out.reason)
    }

    @Test
    fun silenceKeepaliveTriggersMicSpeakOrHeadsetNudgeRespectingInterval() {
        val cfg = LiveConfig(silenceKeepaliveEnabled = true, silenceKeepaliveIntervalSec = 95)

        val tooEarly = SilenceKeepalivePolicy.decideHeartbeat(
            nowMs = 100_000L,
            cfg = cfg,
            state = KeeperState.LIVE_ONLINE,
            signals = LiveSignalsSnapshot(micRecording = true, audioInComm = true, headsetConnected = false),
            lastVoiceActivityMs = 50_000L,
            lastHeartbeatMs = 0L,
        )
        assertEquals(SilenceHeartbeatAction.NONE, tooEarly)

        val speak = SilenceKeepalivePolicy.decideHeartbeat(
            nowMs = 200_000L,
            cfg = cfg,
            state = KeeperState.LIVE_ONLINE,
            signals = LiveSignalsSnapshot(micRecording = true, audioInComm = true, headsetConnected = false),
            lastVoiceActivityMs = 95_000L,
            lastHeartbeatMs = 0L,
        )
        assertTrue(speak is SilenceHeartbeatAction.SPEAK_KEEPALIVE_TO_MIC)

        val headset = SilenceKeepalivePolicy.decideHeartbeat(
            nowMs = 200_000L,
            cfg = cfg,
            state = KeeperState.LIVE_ONLINE,
            signals = LiveSignalsSnapshot(micRecording = true, audioInComm = true, headsetConnected = true),
            lastVoiceActivityMs = 95_000L,
            lastHeartbeatMs = 0L,
        )
        assertTrue(headset is SilenceHeartbeatAction.HEADSET_NUDGE)

        val cooldown = SilenceKeepalivePolicy.decideHeartbeat(
            nowMs = 210_000L,
            cfg = cfg,
            state = KeeperState.LIVE_ONLINE,
            signals = LiveSignalsSnapshot(micRecording = true, audioInComm = true, headsetConnected = false),
            lastVoiceActivityMs = 95_000L,
            lastHeartbeatMs = 200_000L,
        )
        assertEquals(SilenceHeartbeatAction.NONE, cooldown)
    }

    @Test
    fun silenceDropInGeminiTextScreenOrScreenOffDeskTriggersReconnectOrWake() {
        val backToGeminiText = LiveStateMachine.evaluate(
            LiveTickInput(
                nowMs = 200_000L,
                dtSec = 2,
                minuteOfDay = 10 * 60,
                config = LiveConfig(dropGraceSec = 20, autoReconnectOnSilenceDrop = true),
                signals = LiveSignalsSnapshot(inGeminiPkg = true, screenOn = true),
                connectingUntilMs = 0L,
                textWindowUntilMs = 0L,
                textQuotaRemainingSec = 0,
                lastLiveOnlineMs = 190_000L, // 10s ago -> past 8s fast silence-drop grace
                lastAutoPullMs = 100_000L, // >20s cooldown ready
                lastHeadsetRecallMs = 0L,
                automatorRunning = false,
                isSafeForeground = false,
                geminiTextEnteredAtMs = 10_000L, // >180s text buffer expired
            ),
        )
        assertEquals(KeeperState.DROPPED, backToGeminiText.state)
        assertEquals(KeeperAction.RECONNECT_LIVE_DIRECT, backToGeminiText.action)

        val deskScreenOffDrop = LiveStateMachine.evaluate(
            LiveTickInput(
                nowMs = 200_000L,
                dtSec = 2,
                minuteOfDay = 10 * 60,
                config = LiveConfig(autoReconnectOnSilenceDrop = true),
                signals = LiveSignalsSnapshot(screenOn = false, headsetConnected = false),
                connectingUntilMs = 0L,
                textWindowUntilMs = 0L,
                textQuotaRemainingSec = 0,
                lastLiveOnlineMs = 185_000L,
                lastAutoPullMs = 0L,
                lastHeadsetRecallMs = 0L,
                automatorRunning = false,
                isSafeForeground = false,
            ),
        )
        assertEquals(KeeperState.DROPPED, deskScreenOffDrop.state)
        assertEquals(KeeperAction.WAKE_AND_RECONNECT_OR_ALERT, deskScreenOffDrop.action)
    }

    @Test
    fun endedLiveUiTextReturnsFalseEvenInsideGeminiPkg() {
        assertFalse(GeminiNodeMatcher.isActiveLiveUiText("com.google.android.apps.bard", "Live 会话已结束\nAsk Gemini"))
        assertTrue(GeminiNodeMatcher.isActiveLiveUiText("com.google.android.apps.bard", "正在聆听\n结束 Live"))
    }
}
