package io.github.ccch1mneyyy.dsh_app.fish.live.service

import android.content.Context
import android.os.Binder
import android.os.IBinder
import android.os.Parcel
import java.util.concurrent.TimeUnit
import kotlin.system.exitProcess

/**
 * Official Shizuku UserService (runs in shell-uid process, zero AIDL required).
 * Reads real AOSP kernel/system service dumps: media_projection, virtual displays,
 * media.camera active clients, Gemini foregroundServiceType, and appops.
 */
class YumaoShizukuUserService : Binder {
    constructor() : super()

    @Suppress("UNUSED_PARAMETER")
    constructor(context: Context) : super()

    override fun onTransact(code: Int, data: Parcel, reply: Parcel?, flags: Int): Boolean {
        when (code) {
            TRANSACT_PROBE -> {
                data.enforceInterface(DESCRIPTOR)
                val out = runProbeScript()
                reply?.writeNoException()
                reply?.writeString(out)
                return true
            }
            TRANSACT_DESTROY -> {
                data.enforceInterface(DESCRIPTOR)
                reply?.writeNoException()
                exitProcess(0)
            }
        }
        return super.onTransact(code, data, reply, flags)
    }

    private fun runProbeScript(): String {
        return runCatching {
            val proc = ProcessBuilder("sh", "-c", PROBE_SCRIPT)
                .redirectErrorStream(true)
                .start()
            var captured = ""
            val reader = Thread({
                captured = runCatching {
                    proc.inputStream.bufferedReader().use { it.readText() }.take(16_000)
                }.getOrDefault("")
            }, "YumaoShizukuRead")
            reader.start()
            val finished = proc.waitFor(4_500L, TimeUnit.MILLISECONDS)
            if (!finished) {
                runCatching { proc.destroyForcibly() }
                runCatching { reader.join(500L) }
                return captured.ifBlank { "ERR:probe_timeout" }
            }
            runCatching { reader.join(500L) }
            captured
        }.getOrElse { "ERR:${it.javaClass.simpleName}:${it.message}" }
    }

    companion object {
        const val DESCRIPTOR = "io.github.ccch1mneyyy.dsh_app.fish.live.service.IYumaoProbe"
        const val TRANSACT_PROBE = IBinder.FIRST_CALL_TRANSACTION
        const val TRANSACT_DESTROY = 16777115

        val PROBE_SCRIPT = """
            echo "=== MEDIA_PROJECTION ==="
            dumpsys media_projection 2>/dev/null | head -n 80
            echo "=== DISPLAY_VIRTUAL ==="
            dumpsys display 2>/dev/null | grep -i -E "VirtualDisplay|ownerPackageName|mDisplayState|DisplayDeviceInfo|MediaProjection|ScreenCapture|gemini|bard|quicksearchbox" | head -n 80
            echo "=== CAMERA ==="
            dumpsys media.camera 2>/dev/null | head -n 140 | grep -i -E "Active Camera Clients|Client Package Name|Camera ID|Device .* is open|STATE_ACTIVE|bard|quicksearchbox" | head -n 40
            echo "=== AUDIO ==="
            dumpsys audio 2>/dev/null | grep -i -E "REC_ACTIVE|AudioRecording|mode=MODE_IN|googlequicksearchbox|bard" | head -n 40
            echo "=== FGS ==="
            dumpsys activity services com.google.android.googlequicksearchbox 2>/dev/null | grep -i -E "ServiceRecord|isForeground|foregroundServiceType|Live|Voice|Screen|Projection|Camera|Mic" | head -n 60
            dumpsys activity services com.google.android.apps.bard 2>/dev/null | grep -i -E "ServiceRecord|isForeground|foregroundServiceType|Live|Voice|Screen|Projection|Camera|Mic" | head -n 40
            echo "=== APPOPS ==="
            for p in com.google.android.apps.bard com.google.android.googlequicksearchbox; do
              echo "=== ${'$'}p ==="
              cmd appops get ${'$'}p RECORD_AUDIO 2>/dev/null
              cmd appops get ${'$'}p CAMERA 2>/dev/null
              cmd appops get ${'$'}p PROJECT_MEDIA 2>/dev/null
            done
        """.trimIndent()
    }
}
