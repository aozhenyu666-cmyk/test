package io.github.ccch1mneyyy.dsh_app.fish.live

import io.github.ccch1mneyyy.dsh_app.fish.live.core.BriefBuilder
import io.github.ccch1mneyyy.dsh_app.fish.live.core.BriefTemplate
import io.github.ccch1mneyyy.dsh_app.fish.live.core.FragmentItem
import io.github.ccch1mneyyy.dsh_app.fish.live.core.FragmentPacker
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveCheckMode
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FragmentAndBriefTest {

    @Test
    fun splitMessyInputDeduplicatesAndStripsBullets() {
        val raw = """
            - 1. 行测加强论证总把无关项当他因
            • 行测加强论证总把无关项当他因！
            2) 买菜记得先买豆腐再买青菜
            a
        """.trimIndent()
        val parsed = FragmentPacker.splitMessyInput(raw, source = "share", nowMs = 1000L)
        assertEquals(2, parsed.size)
        assertTrue(parsed[0].text.contains("加强论证"))
        assertTrue(parsed[1].text.contains("豆腐"))
    }

    @Test
    fun splitMessyInputParsesJsonArray() {
        val raw = """[{"title":"卡点一：总是发呆"},{"text":"卡点二：买菜乱绕"}]"""
        val parsed = FragmentPacker.splitMessyInput(raw, source = "json", nowMs = 5000L)
        assertEquals(2, parsed.size)
        assertEquals("卡点一：总是发呆", parsed[0].text)
    }

    @Test
    fun packPrioritizesPinnedAndExcludesDone() {
        val items = listOf(
            FragmentItem("1", "普通旧条", createdAt = 10L, pinned = false, status = FragmentItem.STATUS_OPEN),
            FragmentItem("2", "已完成条", createdAt = 99L, pinned = true, status = FragmentItem.STATUS_DONE),
            FragmentItem("3", "置顶关键条", createdAt = 20L, pinned = true, status = FragmentItem.STATUS_OPEN),
            FragmentItem("4", "最新普通条", createdAt = 50L, pinned = false, status = FragmentItem.STATUS_OPEN),
        )
        val packed = FragmentPacker.pack(items, maxChars = 500)
        assertEquals(listOf("3", "4", "1"), packed.includedIds)
        assertTrue(packed.bulletText.startsWith("1. [置顶] 置顶关键条"))
        assertFalse(packed.bulletText.contains("已完成条"))
    }

    @Test
    fun packRespectsCharacterBudget() {
        val items = (1..10).map { idx ->
            FragmentItem("$idx", "测试碎片内容_$idx " + "x".repeat(120), createdAt = idx.toLong())
        }
        val packed = FragmentPacker.pack(items, maxChars = 300)
        assertTrue(packed.bulletText.length <= 300)
        assertTrue(packed.includedIds.size in 1..3)
    }

    @Test
    fun briefBuilderEmbedsCommandTemplateVisualRuleAndFragments() {
        val packed = FragmentPacker.pack(listOf(FragmentItem("1", "复习资料分析截位直除", createdAt = 100L)))
        val brief = BriefBuilder.build(
            template = BriefTemplate.DEFAULTS.first(),
            packed = packed,
            extraCommand = "今天只考这一道",
            checkMode = LiveCheckMode.SCREEN_SHARE_REQUIRED,
        )
        assertTrue(brief.contains("【禁聊体系死命令】"))
        assertTrue(brief.contains("必须共享屏幕"))
        assertTrue(brief.contains("今天只考这一道"))
        assertTrue(brief.contains("复习资料分析截位直除"))
    }
}
