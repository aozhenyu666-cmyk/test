package io.github.ccch1mneyyy.dsh_app.fish.live.service

import android.content.ComponentName
import android.content.Context
import android.content.ServiceConnection
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Parcel
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import rikka.shizuku.Shizuku

/**
 * Manages binding to [YumaoShizukuUserService] (preferred) and falls back to `Shizuku.newProcess`
 * only if binding fails, recording explicit status/error/snippet for X-Ray diagnostics.
 */
object ShizukuProbeClient {
    private val main = Handler(Looper.getMainLooper())
    private val guard = Any()
    private val listenersRegistered = AtomicBoolean(false)
    private val bindingInFlight = AtomicBoolean(false)

    @Volatile private var remoteBinder: IBinder? = null
    @Volatile private var activeConnection: ServiceConnection? = null
    @Volatile private var activeArgs: Shizuku.UserServiceArgs? = null

    @Volatile var lastStatus: String = "idle"
        private set
    @Volatile var lastError: String = ""
        private set
    @Volatile var lastRawSnippet: String = ""
        private set

    private fun ensureLifecycleListeners() {
        if (!listenersRegistered.compareAndSet(false, true)) return
        runCatching {
            Shizuku.addBinderDeadListener {
                clearBinding("shizuku_binder_dead")
            }
            Shizuku.addBinderReceivedListener {
                if (lastStatus == "shizuku_offline") {
                    lastStatus = "shizuku_ready"
                }
            }
        }
    }

    fun clearBinding(note: String = "cleared") {
        synchronized(guard) {
            remoteBinder = null
            activeConnection = null
            activeArgs = null
        }
        lastStatus = note
    }

    private fun packageVersionCode(context: Context): Int = runCatching {
        val pm = context.packageManager
        val info = if (Build.VERSION.SDK_INT >= 33) {
            pm.getPackageInfo(context.packageName, PackageManager.PackageInfoFlags.of(0))
        } else {
            @Suppress("DEPRECATION")
            pm.getPackageInfo(context.packageName, 0)
        }
        if (Build.VERSION.SDK_INT >= 28) info.longVersionCode.toInt()
        else @Suppress("DEPRECATION") info.versionCode
    }.getOrDefault(1)

    private fun ensureBound(context: Context): IBinder? {
        ensureLifecycleListeners()
        synchronized(guard) {
            val existing = remoteBinder
            if (existing != null && existing.isBinderAlive) return existing
            remoteBinder = null
        }
        if (Looper.myLooper() == Looper.getMainLooper()) {
            lastError = "ensureBound_called_on_main"
            return null
        }
        if (!bindingInFlight.compareAndSet(false, true)) {
            lastError = "bind_in_flight"
            return synchronized(guard) { remoteBinder?.takeIf { it.isBinderAlive } }
        }

        val appCtx = context.applicationContext ?: context
        val latch = CountDownLatch(1)
        var boundNow: IBinder? = null
        val args = Shizuku.UserServiceArgs(ComponentName(appCtx, YumaoShizukuUserService::class.java))
            .daemon(false)
            .processNameSuffix("yumao_probe")
            .debuggable(false)
            .version(packageVersionCode(appCtx))

        val conn = object : ServiceConnection {
            override fun onServiceConnected(name: ComponentName?, service: IBinder?) {
                synchronized(guard) {
                    remoteBinder = service
                    activeConnection = this
                    activeArgs = args
                }
                boundNow = service
                bindingInFlight.set(false)
                latch.countDown()
            }

            override fun onServiceDisconnected(name: ComponentName?) {
                synchronized(guard) {
                    if (activeConnection === this) {
                        remoteBinder = null
                        activeConnection = null
                    }
                }
                bindingInFlight.set(false)
            }
        }

        return try {
            val posted = main.post {
                runCatching {
                    Shizuku.bindUserService(args, conn)
                }.onFailure { err ->
                    lastError = "bindUserService:${err.javaClass.simpleName}:${err.message}"
                    bindingInFlight.set(false)
                    latch.countDown()
                }
            }
            if (!posted) {
                lastError = "main_post_failed"
                bindingInFlight.set(false)
                return null
            }
            val ok = runCatching { latch.await(5_000L, TimeUnit.MILLISECONDS) }.getOrDefault(false)
            if (!ok) {
                lastError = "user_service_bind_timeout"
                bindingInFlight.set(false)
                return synchronized(guard) { remoteBinder?.takeIf { it.isBinderAlive } }
            }
            boundNow ?: synchronized(guard) { remoteBinder }
        } finally {
            bindingInFlight.set(false)
        }
    }

    private fun transactProbe(binder: IBinder): String? {
        val data = Parcel.obtain()
        val reply = Parcel.obtain()
        return try {
            data.writeInterfaceToken(YumaoShizukuUserService.DESCRIPTOR)
            if (!binder.transact(YumaoShizukuUserService.TRANSACT_PROBE, data, reply, 0)) {
                lastError = "transact_returned_false"
                return null
            }
            reply.readException()
            reply.readString()
        } catch (t: Throwable) {
            lastError = "transact:${t.javaClass.simpleName}:${t.message}"
            synchronized(guard) {
                if (remoteBinder === binder) remoteBinder = null
            }
            null
        } finally {
            data.recycle()
            reply.recycle()
        }
    }

    private fun legacyNewProcessProbe(): String? {
        return runCatching {
            val method = Shizuku::class.java.getDeclaredMethod(
                "newProcess",
                Array<String>::class.java,
                Array<String>::class.java,
                String::class.java,
            ).apply { isAccessible = true }
            val proc = method.invoke(null, arrayOf("sh", "-c", YumaoShizukuUserService.PROBE_SCRIPT), null, null) as? Process
                ?: run {
                    lastError = "newProcess_null"
                    return@runCatching null
                }
            var captured = ""
            val reader = Thread({
                captured = runCatching {
                    proc.inputStream.bufferedReader().use { it.readText() }.take(16_000)
                }.getOrDefault("")
            }, "YumaoLegacyShizukuRead")
            reader.start()
            val finished = proc.waitFor(4_500L, TimeUnit.MILLISECONDS)
            if (!finished) {
                runCatching { proc.destroyForcibly() }
                runCatching { reader.join(500L) }
                if (captured.isBlank()) {
                    lastError = "newProcess_timeout"
                    return@runCatching null
                }
                return@runCatching captured
            }
            runCatching { reader.join(500L) }
            captured
        }.onFailure { t ->
            lastError = "newProcess:${t.javaClass.simpleName}:${t.message}"
        }.getOrNull()
    }

    fun probeRaw(context: Context): Pair<String?, String> {
        val binderAlive = runCatching {
            Shizuku.pingBinder() || Shizuku.getBinder()?.isBinderAlive == true
        }.getOrDefault(false)
        if (!binderAlive) {
            clearBinding("shizuku_offline")
            lastError = ""
            return null to "shizuku_offline"
        }
        val granted = runCatching {
            Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED
        }.getOrDefault(false)
        if (!granted) {
            lastStatus = "shizuku_ungranted"
            lastError = ""
            return null to "shizuku_ungranted"
        }

        val binder = ensureBound(context)
        if (binder != null && binder.isBinderAlive) {
            val out = transactProbe(binder)
            if (!out.isNullOrBlank() && !out.startsWith("ERR:")) {
                lastStatus = "user_service_ok"
                lastError = ""
                lastRawSnippet = out.take(700)
                return out to "user_service_ok"
            }
            if (out != null && out.startsWith("ERR:")) {
                lastError = out
            }
        }

        val fallback = legacyNewProcessProbe()
        if (!fallback.isNullOrBlank()) {
            lastStatus = "legacy_newProcess_ok"
            lastRawSnippet = fallback.take(700)
            return fallback to "legacy_newProcess_ok"
        }
        lastStatus = "shizuku_probe_failed"
        return null to "shizuku_probe_failed"
    }
}
