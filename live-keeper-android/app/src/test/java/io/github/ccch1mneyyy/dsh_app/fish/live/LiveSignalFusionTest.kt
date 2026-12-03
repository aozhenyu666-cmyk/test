package io.github.ccch1mneyyy.dsh_app.fish.live

import io.github.ccch1mneyyy.dsh_app.fish.live.core.AutoAction
import io.github.ccch1mneyyy.dsh_app.fish.live.core.AutoState
import io.github.ccch1mneyyy.dsh_app.fish.live.core.AutoStepInput
import io.github.ccch1mneyyy.dsh_app.fish.live.core.AutomatorPolicy
import io.github.ccch1mneyyy.dsh_app.fish.live.core.FgsStateReducer
import io.github.ccch1mneyyy.dsh_app.fish.live.core.GeminiNodeMatcher
import io.github.ccch1mneyyy.dsh_app.fish.live.core.KeeperAction
import io.github.ccch1mneyyy.dsh_app.fish.live.core.KeeperState
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveCheckMode
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveConfig
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveSignalsSnapshot
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveStateMachine
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveTickInput
import io.github.ccch1mneyyy.dsh_app.fish.live.core.ShizukuAppOpsParser
import io.github.ccch1mneyyy.dsh_app.fish.live.core.SystemWindowSignalMatcher
import io.github.ccch1mneyyy.dsh_app.fish.live.core.UiNodeSnapshot
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LiveSignalFusionTest {

    @Test
    fun shizukuAppOpsParserDetectsRunningOpsAndIgnoresIdle() {
        val raw = """
            === com.google.android.apps.bard ===
            Uid mode: allow
            RECORD_AUDIO: allow; time=+2s ago; duration=+1m10s; running
            CAMERA: allow; time=+5m ago
            === com.google.android.googlequicksearchbox ===
            PROJECT_MEDIA: allow; state=running
        """.trimIndent()
        val parsed = ShizukuAppOpsParser.parse(raw, probedAtElapsedMs = 1234L)
        assertTrue(parsed.available)
        assertTrue(parsed.micRunning)
        assertFalse(parsed.cameraRunning)
        assertTrue(parsed.screenRunning)
        assertEquals("com.google.android.apps.bard", parsed.matchedPackage)
        assertEquals(1234L, parsed.probedAtElapsedMs)

        val idle = ShizukuAppOpsParser.parse("RECORD_AUDIO: allow; time=+10m ago\nPROJECT_MEDIA: allow")
        assertTrue(idle.available)
        assertFalse(idle.micRunning)
        assertFalse(idle.screenRunning)
    }

    @Test
    fun fgsStateReducerTracksGeminiStartAndStopIgnoringOthers() {
        val events = listOf(
            "com.tencent.mm" to FgsStateReducer.EVENT_FGS_START,
            "com.google.android.googlequicksearchbox" to FgsStateReducer.EVENT_FGS_START,
            "com.tencent.mm" to FgsStateReducer.EVENT_FGS_STOP,
        )
        assertTrue(FgsStateReducer.reduce(events, initialActive = false))

        val stopped = events + ("com.google.android.googlequicksearchbox" to FgsStateReducer.EVENT_FGS_STOP)
        assertFalse(FgsStateReducer.reduce(stopped, initialActive = false))
    }

    @Test
    fun systemWindowMatcherDetectsChineseAndIdIndicators() {
        assertTrue(
            SystemWindowSignalMatcher.hasSystemScreenShareIndicator(
                texts = listOf("正在共享屏幕", "12:34"),
                viewIds = emptyList(),
            ),
        )
        assertTrue(
            SystemWindowSignalMatcher.hasSystemScreenShareIndicator(
                texts = emptyList(),
                viewIds = listOf("com.android.systemui:id/screen_share_chip"),
            ),
        )
        assertFalse(
            SystemWindowSignalMatcher.hasSystemScreenShareIndicator(
                texts = listOf("WLAN", "5G"),
                viewIds = listOf("com.android.systemui:id/battery"),
            ),
        )
    }

    @Test
    fun iqoo12MicRecordingWithRecentGeminiContextCountsAsVoiceOnline() {
        val snap = LiveSignalsSnapshot(
            micRecording = true,
            audioInComm = false,
            recentGeminiContext = true,
            frontPackage = "com.fenbi.android.servant",
            otherCommForeground = false,
        )
        assertTrue(snap.voiceLiveActive)
    }

    @Test
    fun competingWechatForegroundExcludesMicOnlyFalsePositive() {
        val snap = LiveSignalsSnapshot(
            micRecording = true,
            audioInComm = false,
            recentGeminiContext = true,
            frontPackage = "com.tencent.mm",
            otherCommForeground = SystemWindowSignalMatcher.isOtherCommForeground("com.tencent.mm"),
        )
        assertFalse(snap.voiceLiveActive)
    }

    @Test
    fun shizukuProjectMediaAloneSatisfiesScreenShare() {
        val snap = LiveSignalsSnapshot(
            kernelAvailable = true,
            kernelScreenRunning = true,
            virtualDisplayActive = false,
            screenCastNotifActive = false,
        )
        assertTrue(snap.screenShareActive)
        assertTrue(snap.satisfiedFor(LiveCheckMode.SCREEN_SHARE_REQUIRED))
    }

    @Test
    fun modeAOutdoorsAllowsSwitchingAppsAndAccruesTimeWhenShareChipActive() {
        val out = LiveStateMachine.evaluate(
            LiveTickInput(
                nowMs = 500_000L,
                dtSec = 2,
                minuteOfDay = 10 * 60,
                config = LiveConfig(checkMode = LiveCheckMode.SCREEN_SHARE_REQUIRED, strictMode = true),
                signals = LiveSignalsSnapshot(
                    micRecording = true,
                    a11yScreenShareChip = true,
                    frontPackage = "com.fenbi.android.servant",
                    recentGeminiContext = true,
                    a11yBound = true,
                    perceptionHealthy = true,
                ),
                connectingUntilMs = 0L,
                textWindowUntilMs = 0L,
                textQuotaRemainingSec = 0,
                lastLiveOnlineMs = 498_000L,
                lastAutoPullMs = 0L,
                lastHeadsetRecallMs = 0L,
                automatorRunning = false,
                isSafeForeground = false,
            ),
        )
        assertEquals(KeeperState.LIVE_ONLINE, out.state)
        assertEquals(KeeperAction.NONE, out.action)
        assertFalse(out.allowDropLock)
        assertEquals(2, out.accrueEffectiveSec)
    }

    @Test
    fun perceptionChannelsOfflineFailsafeNeverBlindLocks() {
        val out = LiveStateMachine.evaluate(
            LiveTickInput(
                nowMs = 500_000L,
                dtSec = 2,
                minuteOfDay = 10 * 60,
                config = LiveConfig(strictMode = true, autoDropLockEnabled = true),
                signals = LiveSignalsSnapshot(
                    frontPackage = "com.fenbi.android.servant",
                    a11yBound = false,
                    notifListenerConnected = false,
                    usageStatsGranted = false,
                    kernelAvailable = false,
                    perceptionHealthy = false,
                ),
                connectingUntilMs = 0L,
                textWindowUntilMs = 0L,
                textQuotaRemainingSec = 0,
                lastLiveOnlineMs = 0L,
                lastAutoPullMs = 490_000L,
                lastHeadsetRecallMs = 0L,
                automatorRunning = false,
                isSafeForeground = false,
            ),
        )
        assertEquals(KeeperState.DROPPED, out.state)
        assertEquals(KeeperAction.NONE, out.action)
        assertFalse(out.allowDropLock)
        assertEquals("perception_channels_offline", out.reason)
    }

    @Test
    fun chineseLiveUiWithoutWordLiveRecognizedAndEndedRejected() {
        val pkg = "com.google.android.apps.bard"
        assertTrue(GeminiNodeMatcher.isActiveLiveUiText(pkg, "暂停\n共享屏幕\n静音"))
        assertFalse(GeminiNodeMatcher.isActiveLiveUiText(pkg, "实时会话已结束\n向 Gemini 提问"))
    }

    @Test
    fun automatorClickShareTransitionsToSystemConfirmDialogAndCompletes() {
        val geminiPkg = "com.google.android.apps.bard"
        val shareBtn = UiNodeSnapshot(1, geminiPkg, "android.widget.Button", contentDescription = "共享屏幕", isClickable = true)
        val step1 = AutomatorPolicy.decide(
            AutoStepInput(
                state = AutoState.CLICK_SHARE,
                round = 1,
                elapsedMs = 1_000L,
                frontPackage = geminiPkg,
                ownPackage = "io.github.ccch1mneyyy.dsh_app.fish.live",
                brief = "",
                directLive = true,
                requestScreenShare = true,
                requestCamera = false,
                liveSignalOnline = true,
                config = LiveConfig(),
                nodes = listOf(shareBtn),
                sawGeminiWindow = true,
                liveClicked = true,
            ),
        )
        assertEquals(AutoState.CLICK_SHARE_CONFIRM, step1.nextState)
        assertTrue(step1.action is AutoAction.ClickNode)

        val entireScreenBtn = UiNodeSnapshot(2, "com.android.systemui", "android.widget.TextView", text = "共享整个屏幕", isClickable = true)
        val step2 = AutomatorPolicy.decide(
            AutoStepInput(
                state = AutoState.CLICK_SHARE_CONFIRM,
                round = 2,
                elapsedMs = 1_600L,
                frontPackage = "com.android.systemui",
                ownPackage = "io.github.ccch1mneyyy.dsh_app.fish.live",
                brief = "",
                directLive = true,
                requestScreenShare = true,
                requestCamera = false,
                liveSignalOnline = true,
                config = LiveConfig(),
                nodes = listOf(entireScreenBtn),
                sawGeminiWindow = true,
                liveClicked = true,
            ),
        )
        assertEquals(AutoState.CLICK_SHARE_CONFIRM, step2.nextState)
        assertTrue(step2.action is AutoAction.ClickNode)

        val startBtn = UiNodeSnapshot(3, "com.android.systemui", "android.widget.Button", text = "立即开始", isClickable = true)
        val step3 = AutomatorPolicy.decide(
            AutoStepInput(
                state = AutoState.CLICK_SHARE_CONFIRM,
                round = 3,
                elapsedMs = 2_200L,
                frontPackage = "com.android.systemui",
                ownPackage = "io.github.ccch1mneyyy.dsh_app.fish.live",
                brief = "",
                directLive = true,
                requestScreenShare = true,
                requestCamera = false,
                liveSignalOnline = true,
                config = LiveConfig(),
                nodes = listOf(startBtn),
                sawGeminiWindow = true,
                liveClicked = true,
            ),
        )
        assertEquals(AutoState.DONE, step3.nextState)
        assertTrue(step3.action is AutoAction.ClickNode)
    }
}
