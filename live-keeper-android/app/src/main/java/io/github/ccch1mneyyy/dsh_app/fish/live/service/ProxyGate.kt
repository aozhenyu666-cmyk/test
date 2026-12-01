package io.github.ccch1mneyyy.dsh_app.fish.live.service

import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Handler
import android.os.Looper
import android.widget.Toast
import io.github.ccch1mneyyy.dsh_app.fish.live.a11y.LiveA11yService

object ProxyGate {
    val PROXY_PACKAGES = listOf(
        "moe.nb4a",
        "io.nekohasekai.sagernet",
        "io.nekohasekai.sfa",
        "com.v2ray.ang",
        "com.github.metacubex.clash.meta",
        "com.github.kr328.clash",
    )

    private const val WAIT_MS = 90_000L
    private const val POLL_MS = 2_000L
    private val main = Handler(Looper.getMainLooper())
    @Volatile private var waitingRunnable: Runnable? = null

    fun isVpnUp(ctx: Context): Boolean = runCatching {
        val cm = ctx.getSystemService(ConnectivityManager::class.java) ?: return false
        val active = cm.activeNetwork?.let { cm.getNetworkCapabilities(it) }
        if (active?.hasTransport(NetworkCapabilities.TRANSPORT_VPN) == true) return true
        @Suppress("DEPRECATION")
        cm.allNetworks.any { n -> cm.getNetworkCapabilities(n)?.hasTransport(NetworkCapabilities.TRANSPORT_VPN) == true }
    }.getOrDefault(false)

    private fun firstInstalledProxy(ctx: Context): String? = PROXY_PACKAGES.firstOrNull { pkg ->
        runCatching { ctx.packageManager.getLaunchIntentForPackage(pkg) != null }.getOrDefault(false)
    }

    fun ensureProxyThen(ctx: Context, onReady: () -> Unit) {
        val app = ctx.applicationContext ?: ctx
        if (isVpnUp(app)) {
            onReady()
            return
        }
        val pkg = firstInstalledProxy(app)
        if (pkg == null) {
            onReady()
            return
        }
        waitingRunnable?.let { main.removeCallbacks(it) }
        val launch = app.packageManager.getLaunchIntentForPackage(pkg)?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val opened = launch != null && (LiveA11yService.instance?.launchIntent(launch) == true ||
            runCatching { app.startActivity(launch); true }.getOrDefault(false))
        main.post {
            val msg = if (opened) "代理未连：先在 NekoBox 点击连接，连上后自动切入 Gemini" else "代理未连，请先开启代理后重试"
            runCatching { Toast.makeText(app, msg, Toast.LENGTH_LONG).show() }
        }
        if (!opened) return
        val deadline = System.currentTimeMillis() + WAIT_MS
        val tick = object : Runnable {
            override fun run() {
                if (isVpnUp(app)) {
                    waitingRunnable = null
                    onReady()
                    return
                }
                if (System.currentTimeMillis() > deadline) {
                    waitingRunnable = null
                    runCatching { Toast.makeText(app, "90 秒内未连上代理，已取消自动切入", Toast.LENGTH_LONG).show() }
                    return
                }
                main.postDelayed(this, POLL_MS)
            }
        }
        waitingRunnable = tick
        main.postDelayed(tick, POLL_MS)
    }
}
