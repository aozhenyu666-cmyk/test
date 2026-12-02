package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class EmergencyWhitelistPolicyTest {
    @Test
    fun entertainmentAppsAreNeverUnlockedByOfflineDisarm() {
        for (pkg in listOf(
            "tv.danmaku.bili",
            "com.ss.android.ugc.aweme",
            "com.xingin.xhs",
            "com.sina.weibo",
            "com.tencent.tmgp.sgame",
            "com.miHoYo.Yuanshen",
        )) {
            assertTrue("expected entertainment blacklist hit for $pkg", EmergencyWhitelistPolicy.isEntertainmentBlacklisted(pkg))
            assertFalse("offline disarm must refuse entertainment $pkg", EmergencyWhitelistPolicy.isAllowedDuringEmergencyDisarm(pkg))
        }
    }

    @Test
    fun livelihoodEssentialsPassEmergencyDisarm() {
        for (pkg in listOf(
            "com.android.dialer",
            "com.android.mms",
            "com.android.settings",
            "com.tencent.mm",
            "com.eg.android.AlipayGphone",
            "com.autonavi.minimap",
            "com.android.camera2",
            "md.obsidian",
            "io.github.ccch1mneyyy.dsh_app.fish",
        )) {
            assertTrue("livelihood package $pkg should pass offline disarm", EmergencyWhitelistPolicy.isAllowedDuringEmergencyDisarm(pkg))
        }
    }

    @Test
    fun cooldownIs60sWhenEngineHealthyAnd0Offline() {
        assertEquals(60, EmergencyWhitelistPolicy.cooldownSecondsRequired(true))
        assertEquals(0, EmergencyWhitelistPolicy.cooldownSecondsRequired(false))
    }
}
