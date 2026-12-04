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
import io.github.ccch1mneyyy.dsh_app.fish.live.core.ShizukuDumpsysParser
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

    @Test
    fun shizukuDumpsysDetectsMediaProjectionActiveGrant() {
        val raw = """
            === MEDIA_PROJECTION ===
            mProjectionGrant=MediaProjection{packageName='com.google.android.googlequicksearchbox', uid=10123}
            === DISPLAY_VIRTUAL ===
            === CAMERA ===
            Active Camera Clients: []
            === FGS ===
            === APPOPS ===
        """.trimIndent()
        val res = ShizukuDumpsysParser.parse(raw, 100L)
        assertTrue(res.available)
        assertTrue(res.screenRunning)
        assertFalse(res.cameraRunning)
        assertTrue(res.sourceSummary.contains("mp"))
    }

    @Test
    fun shizukuDumpsysDetectsVirtualDisplayOwnerPackage() {
        val raw = """
            === MEDIA_PROJECTION ===
            mProjectionGrant=null
            === DISPLAY_VIRTUAL ===
            DisplayDeviceInfo{"GeminiProjection": uniqueId="virtual:com.google.android.apps.bard,10123"}
            ownerPackageName=com.google.android.apps.bard
            mDisplayState=ON
            === CAMERA ===
            === FGS ===
            === APPOPS ===
        """.trimIndent()
        val res = ShizukuDumpsysParser.parse(raw, 200L)
        assertTrue(res.available)
        assertTrue(res.screenRunning)
        assertTrue(res.sourceSummary.contains("vdisp"))
    }

    @Test
    fun shizukuDumpsysDetectsActiveCameraClientsAndIgnoresEmpty() {
        val activeRaw = """
            === MEDIA_PROJECTION ===
            === DISPLAY_VIRTUAL ===
            === CAMERA ===
            Active Camera Clients:
            [ (Camera ID: 0, Cost: 100, PID: 12345, Score: 0, State: 2, User Id: 0, Client Package Name: com.google.android.googlequicksearchbox, Conflicting Client Devices: {}) ]
            === FGS ===
            === APPOPS ===
        """.trimIndent()
        val active = ShizukuDumpsysParser.parse(activeRaw, 300L)
        assertTrue(active.cameraRunning)
        assertTrue(active.sourceSummary.contains("cam"))

        val emptyRaw = """
            === CAMERA ===
            Active Camera Clients: []
        """.trimIndent()
        val empty = ShizukuDumpsysParser.parse(emptyRaw, 301L)
        assertFalse(empty.cameraRunning)
    }

    @Test
    fun shizukuDumpsysDetectsFgsHexBitmaskTypes() {
        val raw = """
            === MEDIA_PROJECTION ===
            === DISPLAY_VIRTUAL ===
            === CAMERA ===
            === FGS ===
            * ServiceRecord{abc u0 com.google.android.googlequicksearchbox/.live.LiveService}
              isForeground=true foregroundId=12 foregroundServiceType=0xe0
            === APPOPS ===
        """.trimIndent()
        val res = ShizukuDumpsysParser.parse(raw, 400L)
        assertTrue(res.screenRunning)
        assertTrue(res.cameraRunning)
        assertTrue(res.micRunning)
        assertTrue(res.sourceSummary.contains("fgs"))
    }

    @Test
    fun systemCameraPrivacyChipActivatesCameraLiveWithoutShizuku() {
        assertTrue(
            SystemWindowSignalMatcher.hasSystemCameraIndicator(
                texts = listOf("正在使用摄像头"),
                viewIds = listOf("com.android.systemui:id/privacy_chip"),
            ),
        )
        val snap = LiveSignalsSnapshot(
            a11yCameraChip = true,
            micRecording = true,
            recentGeminiContext = true,
            kernelAvailable = false,
        )
        assertTrue(snap.cameraLiveActive)
        assertTrue(snap.satisfiedFor(LiveCheckMode.CAMERA_REQUIRED))
    }

    @Test
    fun liveStateMachineNeverPopsDropLockInsideGeminiWhileAwaitingVisual() {
        val out = LiveStateMachine.evaluate(
            LiveTickInput(
                nowMs = 500_000L,
                dtSec = 2,
                minuteOfDay = 10 * 60,
                config = LiveConfig(checkMode = LiveCheckMode.SCREEN_SHARE_REQUIRED, strictMode = true, autoDropLockEnabled = true),
                signals = LiveSignalsSnapshot(
                    inGeminiPkg = true,
                    uiLiveActive = true,
                    micRecording = true,
                    frontPackage = "com.google.android.apps.bard",
                    a11yBound = true,
                    perceptionHealthy = true,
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
        assertEquals("in_gemini_awaiting_visual", out.reason)
    }

    @Test
    fun shizukuDumpsysHandlesLaunchCookieNullAndStoppedFalseInActiveMediaProjection() {
        val activeRaw = """
            === MEDIA_PROJECTION ===
            mProjectionGrant=MediaProjection{packageName='com.google.android.googlequicksearchbox', mLaunchCookie=null, mStopped=false}
            === DISPLAY_VIRTUAL ===
            === CAMERA ===
            === AUDIO ===
            === FGS ===
            === APPOPS ===
        """.trimIndent()
        val active = ShizukuDumpsysParser.parse(activeRaw, 500L)
        assertTrue(active.screenRunning)
        assertTrue(active.sourceSummary.contains("mp"))

        val stoppedRaw = """
            === MEDIA_PROJECTION ===
            mProjectionGrant=null
            MediaProjection{packageName='com.google.android.googlequicksearchbox', mStopped=true}
        """.trimIndent()
        val stopped = ShizukuDumpsysParser.parse(stoppedRaw, 501L)
        assertFalse(stopped.screenRunning)
    }

    @Test
    fun shizukuDumpsysDetectsVirtualDisplayUniqueIdAndAudioSection() {
        val raw = """
            === MEDIA_PROJECTION ===
            mProjectionGrant=null
            === DISPLAY_VIRTUAL ===
            DisplayDeviceInfo{"GeminiScreen": uniqueId="virtual:com.google.android.googlequicksearchbox,10123", state=ON}
            === CAMERA ===
            Active Camera Clients: []
            === AUDIO ===
            REC_ACTIVE uid=10123 pkg=com.google.android.googlequicksearchbox source=VOICE_COMMUNICATION
            === FGS ===
            === APPOPS ===
        """.trimIndent()
        val res = ShizukuDumpsysParser.parse(raw, 600L)
        assertTrue(res.screenRunning)
        assertTrue(res.micRunning)
        assertTrue(res.sourceSummary.contains("vdisp"))
        assertTrue(res.sourceSummary.contains("audio"))
    }

    @Test
    fun systemAttentionCameraPulseIgnoredWhenShizukuConfirmsNoCamera() {
        val snap = LiveSignalsSnapshot(
            cameraInUse = true,
            kernelAvailable = true,
            kernelCameraRunning = false,
            recentGeminiContext = true,
            inGeminiPkg = false,
        )
        assertFalse(snap.cameraLiveActive)
        assertFalse(snap.voiceLiveActive)
    }

    @Test
    fun attentionCameraPulseWithoutShizukuAndWithoutMicIgnoredInGeminiText() {
        val fakeOut = LiveSignalsSnapshot(
            cameraInUse = true,
            kernelAvailable = false,
            micRecording = false,
            geminiNotifActive = false,
            uiLiveActive = false,
            inGeminiPkg = true,
            recentGeminiContext = true,
        )
        assertFalse(fakeOut.cameraLiveActive)
        assertFalse(fakeOut.voiceLiveActive)

        val realOut = fakeOut.copy(micRecording = true)
        assertTrue(realOut.cameraLiveActive)
        assertTrue(realOut.voiceLiveActive)
    }

    @Test
    fun geminiTextPageGetsThreeMinFreeBufferThenReconnectsDirectly() {
        val withinBuffer = LiveStateMachine.evaluate(
            LiveTickInput(
                nowMs = 200_000L,
                dtSec = 2,
                minuteOfDay = 10 * 60,
                config = LiveConfig(),
                signals = LiveSignalsSnapshot(inGeminiPkg = true, screenOn = true),
                connectingUntilMs = 0L,
                textWindowUntilMs = 0L,
                textQuotaRemainingSec = 0,
                lastLiveOnlineMs = 0L,
                lastAutoPullMs = 0L,
                lastHeadsetRecallMs = 0L,
                automatorRunning = false,
                isSafeForeground = false,
                geminiTextEnteredAtMs = 50_000L,
            ),
        )
        assertEquals(KeeperState.TEXT_QUOTA, withinBuffer.state)
        assertEquals(KeeperAction.NONE, withinBuffer.action)
        assertEquals("gemini_text_auto_buffer", withinBuffer.reason)

        val expired = LiveStateMachine.evaluate(
            LiveTickInput(
                nowMs = 240_000L,
                dtSec = 2,
                minuteOfDay = 10 * 60,
                config = LiveConfig(),
                signals = LiveSignalsSnapshot(inGeminiPkg = true, screenOn = true),
                connectingUntilMs = 0L,
                textWindowUntilMs = 0L,
                textQuotaRemainingSec = 0,
                lastLiveOnlineMs = 0L,
                lastAutoPullMs = 0L,
                lastHeadsetRecallMs = 0L,
                automatorRunning = false,
                isSafeForeground = false,
                geminiTextEnteredAtMs = 50_000L,
            ),
        )
        assertEquals(KeeperState.DROPPED, expired.state)
        assertEquals(KeeperAction.RECONNECT_LIVE_DIRECT, expired.action)
        assertEquals("gemini_text_buffer_expired", expired.reason)
        assertFalse(expired.allowDropLock)
    }

    @Test
    fun schemeOneEscapeGivesEightSecGraceThenPullThenZeroGraceLock() {
        val graceOut = LiveStateMachine.evaluate(
            LiveTickInput(
                nowMs = 105_000L,
                dtSec = 2,
                minuteOfDay = 10 * 60,
                config = LiveConfig(),
                signals = LiveSignalsSnapshot(inGeminiPkg = false, frontPackage = "tv.danmaku.bili"),
                connectingUntilMs = 0L,
                textWindowUntilMs = 0L,
                textQuotaRemainingSec = 0,
                lastLiveOnlineMs = 99_000L,
                lastAutoPullMs = 0L,
                lastHeadsetRecallMs = 0L,
                automatorRunning = false,
                isSafeForeground = false,
                nonSafeEscapeEnteredAtMs = 100_000L,
            ),
        )
        assertEquals(KeeperState.DROPPED, graceOut.state)
        assertEquals(KeeperAction.NONE, graceOut.action)
        assertEquals("drop_grace_window", graceOut.reason)

        val firstPull = LiveStateMachine.evaluate(
            LiveTickInput(
                nowMs = 109_000L,
                dtSec = 2,
                minuteOfDay = 10 * 60,
                config = LiveConfig(),
                signals = LiveSignalsSnapshot(inGeminiPkg = false, frontPackage = "tv.danmaku.bili"),
                connectingUntilMs = 0L,
                textWindowUntilMs = 0L,
                textQuotaRemainingSec = 0,
                lastLiveOnlineMs = 99_000L,
                lastAutoPullMs = 0L,
                lastHeadsetRecallMs = 0L,
                automatorRunning = false,
                isSafeForeground = false,
                nonSafeEscapeEnteredAtMs = 100_000L,
            ),
        )
        assertEquals(KeeperAction.PULL_LIVE, firstPull.action)

        val repeatLock = LiveStateMachine.evaluate(
            LiveTickInput(
                nowMs = 120_000L,
                dtSec = 2,
                minuteOfDay = 10 * 60,
                config = LiveConfig(),
                signals = LiveSignalsSnapshot(inGeminiPkg = false, frontPackage = "tv.danmaku.bili"),
                connectingUntilMs = 0L,
                textWindowUntilMs = 0L,
                textQuotaRemainingSec = 0,
                lastLiveOnlineMs = 99_000L,
                lastAutoPullMs = 109_000L,
                lastHeadsetRecallMs = 0L,
                automatorRunning = false,
                isSafeForeground = false,
                nonSafeEscapeEnteredAtMs = 119_500L,
            ),
        )
        assertEquals(KeeperAction.SHOW_DROP_LOCK, repeatLock.action)
        assertTrue(repeatLock.allowDropLock)
        assertEquals("repeat_escape_lock", repeatLock.reason)
    }

    @Test
    fun geminiTextLaunchGracePreventsImmediateDropLockDuringAppSwitch() {
        val baseNow = 200_000L
        val launching = LiveStateMachine.evaluate(
            LiveTickInput(
                nowMs = baseNow,
                dtSec = 2,
                minuteOfDay = 10 * 60,
                config = LiveConfig(),
                signals = LiveSignalsSnapshot(inGeminiPkg = false, frontPackage = "tv.danmaku.bili"),
                connectingUntilMs = 0L,
                textWindowUntilMs = 0L,
                textQuotaRemainingSec = 0,
                lastLiveOnlineMs = 150_000L,
                lastAutoPullMs = baseNow - 10_000L,
                lastHeadsetRecallMs = 0L,
                automatorRunning = false,
                isSafeForeground = false,
                geminiTextLaunchGraceUntilMs = baseNow + 12_000L,
            ),
        )
        assertEquals(KeeperState.TEXT_QUOTA, launching.state)
        assertEquals(KeeperAction.NONE, launching.action)
        assertFalse(launching.allowDropLock)
        assertEquals("gemini_text_launching", launching.reason)

        val insidePass = LiveStateMachine.evaluate(
            LiveTickInput(
                nowMs = baseNow + 20_000L,
                dtSec = 2,
                minuteOfDay = 10 * 60,
                config = LiveConfig(),
                signals = LiveSignalsSnapshot(inGeminiPkg = true, screenOn = true),
                connectingUntilMs = 0L,
                textWindowUntilMs = 0L,
                textQuotaRemainingSec = 0,
                lastLiveOnlineMs = 150_000L,
                lastAutoPullMs = 0L,
                lastHeadsetRecallMs = 0L,
                automatorRunning = false,
                isSafeForeground = false,
                geminiTextEnteredAtMs = baseNow,
                geminiTextFreeUntilMs = baseNow + 180_000L,
                geminiTextLaunchGraceUntilMs = baseNow + 12_000L,
            ),
        )
        assertEquals(KeeperState.TEXT_QUOTA, insidePass.state)
        assertEquals(KeeperAction.NONE, insidePass.action)
        assertEquals("gemini_text_free_pass", insidePass.reason)

        val expired = LiveStateMachine.evaluate(
            LiveTickInput(
                nowMs = baseNow + 190_000L,
                dtSec = 2,
                minuteOfDay = 10 * 60,
                config = LiveConfig(),
                signals = LiveSignalsSnapshot(inGeminiPkg = true, screenOn = true),
                connectingUntilMs = 0L,
                textWindowUntilMs = 0L,
                textQuotaRemainingSec = 0,
                lastLiveOnlineMs = 150_000L,
                lastAutoPullMs = 0L,
                lastHeadsetRecallMs = 0L,
                automatorRunning = false,
                isSafeForeground = false,
                geminiTextEnteredAtMs = baseNow,
                geminiTextFreeUntilMs = baseNow + 180_000L,
                geminiTextLaunchGraceUntilMs = baseNow + 12_000L,
            ),
        )
        assertEquals(KeeperState.DROPPED, expired.state)
        assertEquals(KeeperAction.RECONNECT_LIVE_DIRECT, expired.action)
        assertEquals("gemini_text_buffer_expired", expired.reason)
    }
}
