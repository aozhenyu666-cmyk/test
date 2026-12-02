package io.github.ccch1mneyyy.dsh_app.fish.live.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class LiveTamperPolicyTest {
    @Before
    fun setUp() {
        LiveTamperPolicy.resetForTest()
    }

    @Test
    fun `detects settings page targeting yumao or dafeiyu with force stop`() {
        assertTrue(
            LiveTamperPolicy.isTamperScreen(
                "com.android.settings",
                "应用信息 语锚Live 强行停止 卸载",
            ),
        )
        assertTrue(
            LiveTamperPolicy.isTamperScreen(
                "com.miui.securitycenter",
                "大肥鱼 结束运行",
            ),
        )
        assertFalse(
            LiveTamperPolicy.isTamperScreen(
                "com.tencent.mm",
                "语锚Live 强行停止",
            ),
        )
        assertFalse(
            LiveTamperPolicy.isTamperScreen(
                "com.android.settings",
                "微信 强行停止 卸载",
            ),
        )
    }

    @Test
    fun `escalates from back_out on 1st strike to lock_and_home on 2nd strike within 20s`() {
        val first = LiveTamperPolicy.evaluateStrike(
            enabled = true,
            emergencyBypassActive = false,
            pkg = "com.android.settings",
            screenText = "语锚Live 强行停止",
            nowWallMs = 10_000L,
        )
        assertEquals(LiveTamperPolicy.Action.BACK_OUT, first)

        // Within 1.5s cooldown should be ignored
        val cooldown = LiveTamperPolicy.evaluateStrike(
            enabled = true,
            emergencyBypassActive = false,
            pkg = "com.android.settings",
            screenText = "语锚Live 强行停止",
            nowWallMs = 10_800L,
        )
        assertEquals(LiveTamperPolicy.Action.NONE, cooldown)

        // Second strike after cooldown escalates
        val second = LiveTamperPolicy.evaluateStrike(
            enabled = true,
            emergencyBypassActive = false,
            pkg = "com.android.settings",
            screenText = "语锚Live 强行停止",
            nowWallMs = 13_000L,
        )
        assertEquals(LiveTamperPolicy.Action.LOCK_AND_HOME, second)
    }

    @Test
    fun `emergency bypass or disabled suppresses tamper defense`() {
        assertEquals(
            LiveTamperPolicy.Action.NONE,
            LiveTamperPolicy.evaluateStrike(
                enabled = true,
                emergencyBypassActive = true,
                pkg = "com.android.settings",
                screenText = "语锚Live 强行停止",
                nowWallMs = 5_000L,
            ),
        )
        assertEquals(
            LiveTamperPolicy.Action.NONE,
            LiveTamperPolicy.evaluateStrike(
                enabled = false,
                emergencyBypassActive = false,
                pkg = "com.android.settings",
                screenText = "语锚Live 强行停止",
                nowWallMs = 5_000L,
            ),
        )
    }
}
