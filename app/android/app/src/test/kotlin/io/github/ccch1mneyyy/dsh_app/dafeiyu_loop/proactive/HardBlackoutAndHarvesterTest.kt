package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.proactive

import io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.intercept.HardBlackoutUiPolicy
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class HardBlackoutAndHarvesterTest {
    @Test
    fun `HardBlackoutUiPolicy hides bypass controls strictly for P1_1 or HARD_BLACKOUT`() {
        assertTrue(HardBlackoutUiPolicy.shouldHideBypassControls("P1.1", "ANY"))
        assertTrue(HardBlackoutUiPolicy.shouldHideBypassControls("P4", "HARD_BLACKOUT"))
        assertFalse(HardBlackoutUiPolicy.shouldHideBypassControls("P3", "CONTRACT_OVERDUE_STRICT"))
        assertFalse(HardBlackoutUiPolicy.shouldHideBypassControls(null, null))

        assertTrue(HardBlackoutUiPolicy.allowGeminiShortcut(listOf("com.google.android.apps.bard")))
        assertFalse(HardBlackoutUiPolicy.allowGeminiShortcut(listOf("md.obsidian")))
        assertFalse(HardBlackoutUiPolicy.allowGeminiShortcut(emptyList()))
    }

    @Test
    fun `GeminiReplyHarvester extracts last untangle block and strips UI noise`() {
        val screen = """
            【大肥鱼 × Gemini 90秒混乱脱困协议 · 禁止讲道理与安慰】
            【脱困落地】
            卡点：一句话写清到底卡在哪
            拍板动作：我刚选定要做的那件事
            起手5分钟：离开这里立刻动手的第一个物理动作

            好的，现在只留这一步：
            【脱困落地】
            卡点：刷知乎和微信之间来回切屏不敢动笔
            拍板动作：合上杂念，完成 5 道资料分析真题
            起手5分钟：打开粉笔拿草稿纸算第 1 题增长率
            向 Gemini 提问
            Gemini Live
        """.trimIndent()

        val harvested = GeminiReplyHarvester.extractStructuredBlock(screen)
        assertNotNull(harvested)
        assertEquals("untangle", harvested!!.kind)
        assertTrue(harvested.rawText.contains("打开粉笔拿草稿纸算第 1 题增长率"))
        assertFalse(harvested.rawText.contains("向 Gemini 提问"))
        assertEquals(16, harvested.fingerprint.length)
        assertEquals(harvested.fingerprint, GeminiReplyHarvester.extractStructuredBlock(screen)!!.fingerprint)
    }

    @Test
    fun `GeminiReplyHarvester ignores prompt template placeholders without real reply`() {
        val promptOnly = """
            【大肥鱼 × Gemini 90秒混乱脱困协议 · 禁止讲道理与安慰】
            3) 我拍板后，严格按以下 3 行输出：
            【脱困落地】
            卡点：一句话写清到底卡在哪
            拍板动作：我刚选定要做的那件事
            起手5分钟：离开这里立刻动手的第一个物理动作
        """.trimIndent()

        assertNull(GeminiReplyHarvester.extractStructuredBlock(promptOnly))
    }

    @Test
    fun `GeminiReplyHarvester extracts partner_distill and contract blocks`() {
        val distill = """
            讨论完成：
            【伙伴沉淀】
            切片：双曲贴现导致拖延启动
            机制：远期激励在分母放大后贬值到零
            下次动作：只看眼前 1 道题，3 分钟立刻动笔
            Ask Gemini
        """.trimIndent()
        val res1 = GeminiReplyHarvester.extractStructuredBlock(distill)
        assertNotNull(res1)
        assertEquals("partner_distill", res1!!.kind)
        assertFalse(res1.rawText.contains("Ask Gemini"))

        val contract = """
            【今日契约】
            核心目标：完成 2 组资料分析并交错题本
            交付物：15 道题纸面演算照片与口头复述
            截止时间：17:30
        """.trimIndent()
        val res2 = GeminiReplyHarvester.extractStructuredBlock(contract)
        assertNotNull(res2)
        assertEquals("contract", res2!!.kind)
        assertTrue(res2.rawText.contains("17:30"))
    }
}
