package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core

/**
 * Pure JVM-testable classifier inspired by Mindful's in-app short-form content blocker.
 * Targets addictive short-video sub-surfaces without blocking legitimate work/chat/lecture tabs.
 */
object ShortVideoGuardPolicy {
    data class Config(
        val enabled: Boolean = false,
        val blockWechatFinder: Boolean = true,
        val blockBiliShorts: Boolean = true,
        val blockDouyinKuaishou: Boolean = true,
        val blockXhsVideo: Boolean = true,
        val blockMoments: Boolean = false,
    )

    data class Match(
        val platform: String,
        val reason: String,
        val goHomeAfterBack: Boolean = false,
    )

    private val DOUYIN_KUAISHOU_PKGS = setOf(
        "com.ss.android.ugc.aweme",
        "com.ss.android.ugc.aweme.lite",
        "com.smile.gifmaker",
        "com.kuaishou.nebula",
    )

    private val BILI_PKGS = setOf(
        "tv.danmaku.bili",
        "com.bilibili.app.in",
    )

    private val BILI_NORMAL_ALLOW = listOf(
        "videodetailsactivity",
        "playeractivity",
        "coursedetail",
        "cheese",
        "search",
    )

    fun classifyShortVideo(
        pkg: String?,
        className: String?,
        config: Config,
        nodeHints: Collection<String> = emptyList(),
    ): Match? {
        if (!config.enabled) return null
        val p = pkg?.trim()?.lowercase().orEmpty()
        if (p.isEmpty()) return null
        val cls = className?.trim()?.lowercase().orEmpty()

        if (p == "com.tencent.mm") {
            if (config.blockWechatFinder && cls.contains("finder")) {
                return Match(platform = "wechat_finder", reason = "微信视频号已拦截（保留微信聊天）")
            }
            if (config.blockMoments && cls.contains("sns")) {
                return Match(platform = "wechat_moments", reason = "微信朋友圈刷流已拦截（保留微信聊天）")
            }
            return null
        }

        if (p in DOUYIN_KUAISHOU_PKGS) {
            if (config.blockDouyinKuaishou) {
                val plat = if (p.contains("gifmaker") || p.contains("kuaishou")) "kuaishou" else "douyin"
                return Match(
                    platform = plat,
                    reason = "短视频信息流已拦截（专注期禁入）",
                    goHomeAfterBack = true,
                )
            }
            return null
        }

        if (p in BILI_PKGS && config.blockBiliShorts) {
            if (BILI_NORMAL_ALLOW.any { cls.contains(it) }) return null
            val hintHit = nodeHints.any { h ->
                h.contains("竖屏模式") || h.contains("推荐视频流")
            }
            if (cls.contains("story") || cls.contains("pegasus") || cls.contains("short") || hintHit) {
                return Match(platform = "bili_shorts", reason = "B站竖屏/推荐流已拦截（保留横屏网课）")
            }
            return null
        }

        if (p == "com.xingin.xhs" && config.blockXhsVideo) {
            if (cls.contains("matrixvideo") || cls.contains("note.videofeed") || cls.contains("video")) {
                return Match(platform = "xhs_video", reason = "小红书视频流已拦截（保留图文检索）")
            }
        }
        return null
    }
}
