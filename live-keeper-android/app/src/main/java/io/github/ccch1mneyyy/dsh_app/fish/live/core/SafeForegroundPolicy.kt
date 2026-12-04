package io.github.ccch1mneyyy.dsh_app.fish.live.core

/**
 * 纯 JVM 可测前景安全放行策略（互保白名单）：
 * 确保用户在严格接管模式下切回「语锚Live」本身（含改语音/参数设置/标定）、
 * 「大肥鱼」、VPN 代理、系统桌面/设置/权限弹窗或输入法时，绝不触发自锁或强行拉走。
 */
object SafeForegroundPolicy {
    val DAFEIYU_PACKAGES = setOf(
        FishLiveProtocol.PKG_DSH_FISH,
        FishLiveProtocol.PKG_DSH_BASE,
        "io.github.ccch1mneyyy.dsh_app.fish.guardian",
    )

    val PROXY_PACKAGES = setOf(
        "moe.nb4a",
        "io.nekohasekai.sfa",
        "io.nekohasekai.sagernet",
        "com.v2ray.ang",
        "com.github.kr328.clash",
        "com.github.metacubex.clash.meta",
    )

    val SYSTEM_AND_SETTINGS_PACKAGES = setOf(
        "android",
        "com.android.phone",
        "com.android.incallui",
        "com.android.dialer",
        "com.google.android.dialer",
        "com.android.server.telecom",
        "com.android.settings",
        "com.android.systemui",
        "com.android.permissioncontroller",
        "com.google.android.permissioncontroller",
        "com.android.packageinstaller",
        "com.google.android.packageinstaller",
        "com.vivo.permissionmanager",
        "com.vivo.upslide",
        "com.vivo.smartmultiwindow",
        "com.vivo.floatingwindow",
        "com.vivo.launcher",
        "com.bbk.launcher2",
        "com.android.launcher",
        "com.android.launcher3",
        "com.miui.home",
        "com.oppo.launcher",
        "com.huawei.android.launcher",
        "com.hihonor.android.launcher",
        "com.sec.android.app.launcher",
        "com.google.android.apps.nexuslauncher",
        "com.realme.launcher",
        "com.oneplus.launcher",
        "moe.shizuku.privileged.api",
        "com.android.documentsui",
        "com.google.android.documentsui",
        "com.google.android.providers.media.module",
        "com.android.providers.media.module",
        "com.android.intentresolver",
        "com.google.android.gms",
    )

    private val IME_RE = Regex("(inputmethod|\\.input($|_|\\.)|keyboard|gboard|sogou|baidu\\.input|iflytek|wetype)")

    fun isInputMethodPackage(pkg: String?): Boolean {
        val clean = pkg?.trim()?.lowercase().orEmpty()
        if (clean.isEmpty()) return false
        return IME_RE.containsMatchIn(clean)
    }

    fun isSafeForeground(
        frontPackage: String?,
        ownPackage: String = FishLiveProtocol.PKG_FISH_LIVE,
        ownUiResumed: Boolean = false,
        calibratorShowing: Boolean = false,
        extraWhitelist: List<String> = emptyList(),
    ): Boolean {
        if (ownUiResumed || calibratorShowing) return true
        val p = frontPackage?.trim().orEmpty()
        if (p.isEmpty()) return false
        if (p == ownPackage || p == FishLiveProtocol.PKG_FISH_LIVE) return true
        if (p in DAFEIYU_PACKAGES) return true
        if (p in PROXY_PACKAGES) return true
        if (p in SYSTEM_AND_SETTINGS_PACKAGES) return true
        if (extraWhitelist.any { it.trim() == p }) return true
        val low = p.lowercase()
        if (low.endsWith(".launcher") || low.endsWith(".launcher2") || low.endsWith(".launcher3")) return true
        if (IME_RE.containsMatchIn(low)) return true
        return false
    }
}
