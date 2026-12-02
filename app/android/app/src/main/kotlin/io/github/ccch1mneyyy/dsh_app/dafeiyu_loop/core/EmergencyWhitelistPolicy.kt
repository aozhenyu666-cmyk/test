package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core

/**
 * 民生安全白名单与离线逃生舱硬防线（纯 JVM 可测）：
 * - 通知栏本地「紧急解除」（3 次 × 10 分钟）绝不允许放行 B站 / 抖音 / 小红书 / 微博 / 游戏等高多巴胺黑名单；
 * - 仅放行民生必需品（电话、短信、系统设置、微信、支付宝、地图、相机、Obsidian、DSH 本身）；
 * - 引擎在线且健康时点按本地紧急解除需强制经过 60 秒冷静读秒，引擎离线/崩盘时直通。
 */
object EmergencyWhitelistPolicy {
    const val COOLDOWN_WHEN_ONLINE_SECONDS = 60

    val LIVELIHOOD_PACKAGES: Set<String> = setOf(
        // 电话与通话
        "com.android.dialer",
        "com.google.android.dialer",
        "com.android.incallui",
        "com.android.server.telecom",
        "com.android.phone",
        "com.vivo.dialer",
        "com.huawei.contacts",
        "com.miui.contacts",
        "com.oppo.contacts",
        "com.samsung.android.dialer",
        // 短信
        "com.android.mms",
        "com.android.messaging",
        "com.google.android.apps.messaging",
        "com.vivo.mms",
        // 系统设置 / 权限 / 安装包外基础设施
        "com.android.settings",
        "com.android.permissioncontroller",
        "com.google.android.permissioncontroller",
        "com.android.systemui",
        // 通讯与支付民生必需
        "com.tencent.mm",
        "com.eg.android.AlipayGphone",
        // 出行地图
        "com.autonavi.minimap",
        "com.baidu.BaiduMap",
        "com.tencent.map",
        // 相机（就医拍病历 / 学习拍错题交 Gemini）
        "com.android.camera",
        "com.android.camera2",
        "com.vivo.camera",
        "com.android.camera.CameraActivity",
        "com.huawei.camera",
        "com.miui.camera",
        "com.oppo.camera",
        // 学习与系统本体
        "md.obsidian",
        "io.github.ccch1mneyyy.dsh_app",
        "io.github.ccch1mneyyy.dsh_app.fish",
    )

    val ENTERTAINMENT_BLACKLIST_EXACT: Set<String> = setOf(
        "tv.danmaku.bili",
        "tv.danmaku.bilibilihd",
        "com.ss.android.ugc.aweme",
        "com.ss.android.ugc.aweme.lite",
        "com.smile.gifmaker",
        "com.kuaishou.nebula",
        "com.xingin.xhs",
        "com.sina.weibo",
        "com.weico.international",
        "com.zhihu.android",
        "com.qiyi.video",
        "com.tencent.qqlive",
        "com.youku.phone",
        "com.hunantv.imgo.activity",
        "com.netease.cloudmusic",
        "com.tencent.qqmusic",
    )

    val ENTERTAINMENT_BLACKLIST_PREFIXES: List<String> = listOf(
        "com.tencent.tmgp.",
        "com.miHoYo.",
        "com.netease.game",
        "com.supercell.",
        "com.hypergryph.",
    )

    fun isEntertainmentBlacklisted(pkg: String?): Boolean {
        val p = pkg?.trim().orEmpty()
        if (p.isEmpty()) return false
        if (p in ENTERTAINMENT_BLACKLIST_EXACT) return true
        return ENTERTAINMENT_BLACKLIST_PREFIXES.any { p.startsWith(it) }
    }

    /**
     * 离线紧急解除是否放行 [pkg]：
     * 娱乐黑名单一票否决；其余仅在 [isNeverLock]（系统底座）或 [LIVELIHOOD_PACKAGES]（民生清单）内时才放行。
     */
    fun isAllowedDuringEmergencyDisarm(pkg: String?, isNeverLock: Boolean = false): Boolean {
        val p = pkg?.trim().orEmpty()
        if (p.isEmpty()) return false
        if (isEntertainmentBlacklisted(p)) return false
        if (isNeverLock || p in LIVELIHOOD_PACKAGES) return true
        if (p.contains(".dialer") || p.contains(".contacts") || p.endsWith(".mms") || p.contains(".camera")) {
            return true
        }
        return false
    }

    fun cooldownSecondsRequired(engineRunningAndHealthy: Boolean): Int =
        if (engineRunningAndHealthy) COOLDOWN_WHEN_ONLINE_SECONDS else 0
}
