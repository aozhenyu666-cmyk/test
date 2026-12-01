package io.github.ccch1mneyyy.dsh_app.fish.live

import io.github.ccch1mneyyy.dsh_app.fish.live.core.AutoAction
import io.github.ccch1mneyyy.dsh_app.fish.live.core.AutoState
import io.github.ccch1mneyyy.dsh_app.fish.live.core.AutoStepInput
import io.github.ccch1mneyyy.dsh_app.fish.live.core.AutomatorPolicy
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveConfig
import io.github.ccch1mneyyy.dsh_app.fish.live.core.UiNodeSnapshot
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AutomatorPolicyTest {

    private val geminiPkg = "com.google.android.apps.bard"

    private fun baseStep(
        state: AutoState,
        nodes: List<UiNodeSnapshot> = emptyList(),
        directLive: Boolean = false,
        config: LiveConfig = LiveConfig(),
        liveMissRounds: Int = 0,
        sawGemini: Boolean = true,
        requestShare: Boolean = false,
    ) = AutoStepInput(
        state = state,
        round = 1,
        elapsedMs = 1500L,
        frontPackage = geminiPkg,
        ownPackage = "io.github.ccch1mneyyy.dsh_app.fish.live",
        brief = "【禁聊体系死命令】直奔第一题",
        directLive = directLive,
        requestScreenShare = requestShare,
        requestCamera = false,
        liveSignalOnline = false,
        config = config,
        nodes = nodes,
        sawGeminiWindow = sawGemini,
        liveMissRounds = liveMissRounds,
    )

    @Test
    fun waitGeminiRoutesToPasteOrDirectLive() {
        val injectOut = AutomatorPolicy.decide(baseStep(AutoState.WAIT_GEMINI, directLive = false, sawGemini = false))
        assertEquals(AutoState.PASTE_BRIEF, injectOut.nextState)

        val directOut = AutomatorPolicy.decide(baseStep(AutoState.WAIT_GEMINI, directLive = true, sawGemini = false))
        assertEquals(AutoState.CLICK_LIVE, directOut.nextState)
    }

    @Test
    fun pasteAndSendFlowMatchesInputAndSendButton() {
        val inputNode = UiNodeSnapshot(1, geminiPkg, "android.widget.EditText", isEditable = true, supportsSetText = true)
        val pasteOut = AutomatorPolicy.decide(baseStep(AutoState.PASTE_BRIEF, nodes = listOf(inputNode)))
        assertTrue(pasteOut.action is AutoAction.PasteBrief)
        assertEquals(AutoState.CLICK_SEND, pasteOut.nextState)

        val sendNode = UiNodeSnapshot(2, geminiPkg, "android.widget.Button", contentDescription = "Send", isClickable = true)
        val sendOut = AutomatorPolicy.decide(baseStep(AutoState.CLICK_SEND, nodes = listOf(sendNode)))
        assertTrue(sendOut.action is AutoAction.ClickNode)
        assertEquals(AutoState.WAIT_REPLY, sendOut.nextState)
    }

    @Test
    fun semanticLiveMissFallsBackToCalibratedGestureTap() {
        val cfg = LiveConfig(liveBtnX = 0.88f, liveBtnY = 0.91f)
        val miss1 = AutomatorPolicy.decide(baseStep(AutoState.CLICK_LIVE, nodes = emptyList(), config = cfg, liveMissRounds = 0))
        assertEquals(AutoAction.Wait, miss1.action)
        assertEquals(1, miss1.liveMissRounds)

        val miss2 = AutomatorPolicy.decide(baseStep(AutoState.CLICK_LIVE, nodes = emptyList(), config = cfg, liveMissRounds = 1))
        assertTrue(miss2.action is AutoAction.TapCoordinate)
        val tap = miss2.action as AutoAction.TapCoordinate
        assertEquals(0.88f, tap.xRatio, 0.001f)
        assertEquals(0.91f, tap.yRatio, 0.001f)
        assertEquals(AutoState.VERIFY_LIVE, miss2.nextState)
    }

    @Test
    fun verifyLiveTransitionsToScreenShareWhenRequested() {
        val inLiveNodes = listOf(UiNodeSnapshot(10, geminiPkg, "android.widget.TextView", text = "正在聆听"))
        val out = AutomatorPolicy.decide(baseStep(AutoState.VERIFY_LIVE, nodes = inLiveNodes, requestShare = true))
        assertEquals(AutoState.CLICK_SHARE, out.nextState)
    }

    @Test
    fun foregroundSwitchToOtherAppAbortsCleanly() {
        val input = baseStep(AutoState.PASTE_BRIEF, sawGemini = true).copy(frontPackage = "com.tencent.mm")
        val out = AutomatorPolicy.decide(input)
        assertEquals(AutoState.ABORTED, out.nextState)
        assertTrue(out.action is AutoAction.Abort)
    }
}
