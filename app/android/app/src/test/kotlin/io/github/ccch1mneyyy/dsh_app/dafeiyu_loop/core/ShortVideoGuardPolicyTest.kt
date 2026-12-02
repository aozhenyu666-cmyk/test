package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class ShortVideoGuardPolicyTest {
    private val cfgAll = ShortVideoGuardPolicy.Config(enabled = true)

    @Test
    fun `disabled config matches nothing`() {
        val hit = ShortVideoGuardPolicy.classifyShortVideo(
            "com.tencent.mm",
            "com.tencent.mm.plugin.finder.ui.FinderHomeAffinityUI",
            ShortVideoGuardPolicy.Config(enabled = false),
        )
        assertNull(hit)
    }

    @Test
    fun `wechat blocks finder while keeping normal chat intact`() {
        val chat = ShortVideoGuardPolicy.classifyShortVideo(
            "com.tencent.mm",
            "com.tencent.mm.ui.LauncherUI",
            cfgAll,
        )
        assertNull(chat)

        val finder = ShortVideoGuardPolicy.classifyShortVideo(
            "com.tencent.mm",
            "com.tencent.mm.plugin.finder.ui.FinderHomeAffinityUI",
            cfgAll,
        )
        assertNotNull(finder)
        assertEquals("wechat_finder", finder?.platform)
    }

    @Test
    fun `bilibili blocks shorts feed while keeping course and player intact`() {
        val course = ShortVideoGuardPolicy.classifyShortVideo(
            "tv.danmaku.bili",
            "com.bilibili.video.videodetail.VideoDetailsActivity",
            cfgAll,
            nodeHints = listOf("竖屏模式"),
        )
        assertNull(course)

        val story = ShortVideoGuardPolicy.classifyShortVideo(
            "tv.danmaku.bili",
            "com.bilibili.video.story.StoryVideoActivity",
            cfgAll,
        )
        assertNotNull(story)
        assertEquals("bili_shorts", story?.platform)
    }

    @Test
    fun `douyin kuaishou and xiaohongshu video feed classify accurately`() {
        val dy = ShortVideoGuardPolicy.classifyShortVideo(
            "com.ss.android.ugc.aweme",
            "com.ss.android.ugc.aweme.main.MainActivity",
            cfgAll,
        )
        assertNotNull(dy)
        assertEquals("douyin", dy?.platform)
        assertEquals(true, dy?.goHomeAfterBack)

        val xhsText = ShortVideoGuardPolicy.classifyShortVideo(
            "com.xingin.xhs",
            "com.xingin.xhs.index.v2.IndexActivityV2",
            cfgAll,
        )
        assertNull(xhsText)

        val xhsVideo = ShortVideoGuardPolicy.classifyShortVideo(
            "com.xingin.xhs",
            "com.xingin.matrix.notedetail.MatrixVideoFeedActivity",
            cfgAll,
        )
        assertNotNull(xhsVideo)
        assertEquals("xhs_video", xhsVideo?.platform)
    }
}
