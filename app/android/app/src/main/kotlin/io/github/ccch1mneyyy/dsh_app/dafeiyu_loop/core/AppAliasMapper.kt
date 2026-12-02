package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core

/**
 * 中文应用别名 -> Android 包名映射 + 大鱼鲸澜「定向限时通行证」请求校验（纯 JVM 可测）。
 * 单次仅放行 1 个指定 App，限时 15–30 分钟，到期自动回锁。
 */
data class TargetedPassPlan(
    val ok: Boolean,
    val packageName: String = "",
    val appLabel: String = "",
    val minutes: Int = 15,
    val reason: String = "",
    val error: String = "",
)

object AppAliasMapper {
    const val MIN_PASS_MINUTES = 15
    const val MAX_PASS_MINUTES = 30
    const val MIN_REASON_CHARS = 6

    private val BUILTIN_ALIASES: Map<String, Pair<String, String>> = linkedMapOf(
        "微信" to ("com.tencent.mm" to "微信"),
        "wechat" to ("com.tencent.mm" to "微信"),
        "支付宝" to ("com.eg.android.AlipayGphone" to "支付宝"),
        "alipay" to ("com.eg.android.AlipayGphone" to "支付宝"),
        "b站" to ("tv.danmaku.bili" to "哔哩哔哩"),
        "bilibili" to ("tv.danmaku.bili" to "哔哩哔哩"),
        "哔哩哔哩" to ("tv.danmaku.bili" to "哔哩哔哩"),
        "知乎" to ("com.zhihu.android" to "知乎"),
        "抖音" to ("com.ss.android.ugc.aweme" to "抖音"),
        "小红书" to ("com.xingin.xhs" to "小红书"),
        "微博" to ("com.sina.weibo" to "微博"),
        "淘宝" to ("com.taobao.taobao" to "淘宝"),
        "拼多多" to ("com.xunmeng.pinduoduo" to "拼多多"),
        "美团" to ("com.sankuai.meituan" to "美团"),
        "高德" to ("com.autonavi.minimap" to "高德地图"),
        "高德地图" to ("com.autonavi.minimap" to "高德地图"),
        "百度地图" to ("com.baidu.BaiduMap" to "百度地图"),
        "百度网盘" to ("com.baidu.netdisk" to "百度网盘"),
        "qq" to ("com.tencent.mobileqq" to "QQ"),
        "网易云" to ("com.netease.cloudmusic" to "网易云音乐"),
        "网易云音乐" to ("com.netease.cloudmusic" to "网易云音乐"),
        "obsidian" to ("md.obsidian" to "Obsidian"),
        "黑曜石" to ("md.obsidian" to "Obsidian"),
        "gemini" to ("com.google.android.apps.bard" to "Gemini"),
        "chrome" to ("com.android.chrome" to "Chrome"),
    )

    fun resolvePackage(rawInput: String?, installedLabels: Map<String, String> = emptyMap()): Pair<String, String>? {
        val raw = rawInput?.trim().orEmpty()
        if (raw.isEmpty()) return null
        val lower = raw.lowercase()
        BUILTIN_ALIASES[lower]?.let { return it }
        // Check partial alias match (e.g., "打开B站看网课" or "微信联系")
        for ((alias, pair) in BUILTIN_ALIASES) {
            if (lower == alias || lower.contains(alias)) return pair
        }
        // Check installed packages from Android PackageManager (pkg -> appLabel)
        for ((pkg, label) in installedLabels) {
            val cleanPkg = pkg.trim()
            val cleanLabel = label.trim()
            if (cleanPkg.equals(raw, ignoreCase = true) || cleanLabel.equals(raw, ignoreCase = true)) {
                return cleanPkg to cleanLabel.ifBlank { cleanPkg }
            }
        }
        for ((pkg, label) in installedLabels) {
            val cleanLabel = label.trim()
            if (cleanLabel.isNotEmpty() && (cleanLabel.contains(raw, ignoreCase = true) || raw.contains(cleanLabel, ignoreCase = true))) {
                return pkg.trim() to cleanLabel
            }
        }
        // Explicit Android package name syntax
        if (Regex("""^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$""").matches(raw)) {
            return raw to raw
        }
        return null
    }

    fun planTargetedPass(
        appInput: String?,
        minutesRequested: Int,
        rawReason: String?,
        dailyUsed: Int,
        dailyCap: Int = 3,
        installedLabels: Map<String, String> = emptyMap(),
    ): TargetedPassPlan {
        if (dailyUsed >= dailyCap.coerceAtLeast(1)) {
            return TargetedPassPlan(ok = false, error = "今日定向限时通行证已达 $dailyCap 次上限")
        }
        val cleanReason = rawReason?.trim().orEmpty()
        val nonSpaceLen = cleanReason.replace(Regex("""\s+"""), "").length
        if (nonSpaceLen < MIN_REASON_CHARS) {
            return TargetedPassPlan(ok = false, error = "向鲸澜申请定向通行证需写明至少 $MIN_REASON_CHARS 字原因或产出承诺")
        }
        val resolved = resolvePackage(appInput, installedLabels)
            ?: return TargetedPassPlan(ok = false, error = "无法识别应用「${appInput ?: ""}」，请给常见中文名或完整包名")
        val clampedMin = minutesRequested.coerceIn(MIN_PASS_MINUTES, MAX_PASS_MINUTES)
        return TargetedPassPlan(
            ok = true,
            packageName = resolved.first,
            appLabel = resolved.second,
            minutes = clampedMin,
            reason = cleanReason.take(120),
        )
    }
}
