package io.github.ccch1mneyyy.dsh_app.performance

import android.content.Context
import android.os.Build
import android.os.PowerManager

/** Launch-side adapter shared by the activity shortcut and every engine launch mode. */
object PerformancePolicy {
    private const val PREFS = "FlutterSharedPreferences"
    private const val MODE = "flutter.performance.mode"
    private const val AUTO_START = "flutter.auto_start_local"

    /** Facts were read on a worker. Re-read preferences at the decision, never store a derived default. */
    fun autoStart(context: Context, profile: DeviceProfile): Boolean {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (prefs.contains(AUTO_START)) return prefs.getBoolean(AUTO_START, true)
        return PerformanceRules.autoStart(profile.tier, prefs.getString(MODE, null), null, hot(context))
    }

    /** Mutates only the two budget entries; manifest flags and explicit launch values remain intact. */
    fun applyEngineEnvironment(context: Context, env: MutableMap<String, String>, argv: List<String>, launchEnv: Map<String, String>) {
        val p = DevicePerformance.read(context)
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val light = PerformanceRules.lightweight(p.tier, prefs.getString(MODE, null), hot(context))
        env.putAll(PerformanceRules.engineEnvironment(p, light, env, PerformanceRules.manifestEnvironment(argv, launchEnv)))
        // Android 12+ lmkd / PhantomProcessKiller stability cap: keep Node V8 heap <= 768 MiB and
        // compact semi-space so background companion engine never sits above Android memory kill thresholds.
        if (!env.containsKey("NODE_OPTIONS_RAW")) {
            val baseOpts = env["NODE_OPTIONS"].orEmpty()
            val cappedOpts = mobileStabilityNodeOptions(baseOpts, p.totalMemoryBytes)
            if (cappedOpts != baseOpts) env["NODE_OPTIONS"] = cappedOpts
        }
    }

    internal fun mobileStabilityNodeOptions(baseOpts: String, totalMemoryBytes: Long?): String {
        val capMib = if (totalMemoryBytes != null && totalMemoryBytes in 1 until PerformanceRules.LOW_MEMORY_BYTES) 512 else 768
        val sanitized = Regex("(?:^|\\s)--optimize-for-size(?=\\s|$)").replace(baseOpts, " ")
        val replaced = Regex("--max-old-space-size=\\d+").replace(sanitized) { mr ->
            val parsed = mr.value.substringAfter('=').toIntOrNull() ?: capMib
            "--max-old-space-size=${minOf(parsed, capMib)}"
        }
        val normalized = replaced.trim().replace(Regex("\\s{2,}"), " ")
        val extra = buildList {
            if (!normalized.contains("--max-semi-space-size")) add("--max-semi-space-size=16")
        }
        return (listOf(normalized) + extra).filter { it.isNotEmpty() }.joinToString(" ")
    }

    private fun hot(context: Context): Boolean = ThermalRuntime.lightweight ?: if (Build.VERSION.SDK_INT < 29) false else runCatching {
        val manager = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        (manager?.currentThermalStatus ?: 0) >= ThermalPolicy.MODERATE
    }.getOrDefault(false)
}

/** Shared only within this process. The listener's recovery hysteresis applies to later launches too. */
internal object ThermalRuntime {
    @Volatile var lightweight: Boolean? = null
}
