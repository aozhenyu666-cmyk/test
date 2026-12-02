package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AppAliasMapperTest {
    @Test
    fun resolvesChineseNamesAndInstalledLabelsToRealPackages() {
        assertEquals("com.tencent.mm", AppAliasMapper.resolvePackage("微信")?.first)
        assertEquals("tv.danmaku.bili", AppAliasMapper.resolvePackage("B站")?.first)
        assertEquals("com.eg.android.AlipayGphone", AppAliasMapper.resolvePackage("支付宝")?.first)
        assertEquals(
            "com.example.custom",
            AppAliasMapper.resolvePackage("极客时间", mapOf("com.example.custom" to "极客时间"))?.first,
        )
    }

    @Test
    fun targetedPassClampsMinutesAndEnforcesReasonAndCap() {
        val shortReason = AppAliasMapper.planTargetedPass("B站", 20, "看会儿", dailyUsed = 0)
        assertFalse(shortReason.ok)

        val capped = AppAliasMapper.planTargetedPass("微信", 20, "回复家里医院重要消息", dailyUsed = 3, dailyCap = 3)
        assertFalse(capped.ok)

        val valid = AppAliasMapper.planTargetedPass("B站", 90, "只看行测资料分析第3节网课", dailyUsed = 1)
        assertTrue(valid.ok)
        assertEquals("tv.danmaku.bili", valid.packageName)
        assertEquals(AppAliasMapper.MAX_PASS_MINUTES, valid.minutes)
    }
}
