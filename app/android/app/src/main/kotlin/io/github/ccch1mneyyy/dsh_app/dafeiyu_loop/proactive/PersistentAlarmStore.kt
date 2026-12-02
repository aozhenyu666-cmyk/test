package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.proactive

import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.speech.tts.TextToSpeech
import android.util.Log
import io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core.HardwareAlarmPolicy
import io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core.PersistedUrgentAlarm
import io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.focus.FocusRuntime
import java.util.Locale

/**
 * 硬件强唤醒持久化仓库 + 渐强震动 + Android 原生 TTS 播报 + 5 分钟连环重震。
 * 完全脱离 Node 引擎运行：开机自启与仅划掉未入轨场景皆可离线执行。
 */
object PersistentAlarmStore {
    private const val TAG = "DshPersistentAlarm"
    private const val PREFS = "dsh_persistent_alarms"
    private const val KEY_LIST = "alarms_json"

    @Volatile private var tts: TextToSpeech? = null
    @Volatile private var ttsReady: Boolean = false

    fun loadAll(ctx: Context): List<PersistedUrgentAlarm> = runCatching {
        val raw = ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_LIST, null)
        HardwareAlarmPolicy.decodeList(raw)
    }.getOrDefault(emptyList())

    fun saveAll(ctx: Context, list: List<PersistedUrgentAlarm>) {
        runCatching {
            ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit()
                .putString(KEY_LIST, HardwareAlarmPolicy.encodeList(list.takeLast(12)))
                .apply()
        }.onFailure { Log.w(TAG, "save alarms failed", it) }
    }

    fun scheduleUrgent(ctx: Context, alarm: PersistedUrgentAlarm) {
        val current = loadAll(ctx).filterNot { it.id == alarm.id }
        saveAll(ctx, current + alarm)
        restoreNextAlarm(ctx)
    }

    fun markEnteredActiveTask(ctx: Context, alarmId: String? = null) {
        val current = loadAll(ctx)
        val next = current.map { a ->
            if (alarmId == null || a.id == alarmId) a.copy(active = false) else a
        }
        saveAll(ctx, next)
        restoreNextAlarm(ctx)
    }

    fun restoreNextAlarm(ctx: Context) {
        val now = System.currentTimeMillis()
        val earliest = HardwareAlarmPolicy.earliestPendingTrigger(loadAll(ctx), now)
        if (earliest != null) {
            WakeAlarm.scheduleUrgentHardware(ctx, earliest.triggerAtMs.coerceAtLeast(now + 1_500L))
        }
    }

    fun onUrgentFired(ctx: Context) {
        val appCtx = ctx.applicationContext
        val now = System.currentTimeMillis()
        val list = loadAll(appCtx)
        val due = list.filter { it.active && it.triggerAtMs <= now + 30_000L }
            .minByOrNull { it.triggerAtMs }
            ?: PersistedUrgentAlarm(
                id = "urgent-default",
                triggerAtMs = now,
                title = "大肥鱼强唤醒",
                ttsText = "固定任务时段已到，请立刻进入唯一主线或刷题解锁",
            )
        triggerCrescendoVibration(appCtx)
        speakFallback(appCtx, due.ttsText)
        val enteredS2 = runCatching { FocusRuntime.isActive() || ProactiveRuntime.isStrictSession() }.getOrDefault(false)
        val chained = HardwareAlarmPolicy.planNextChainAlarm(due, enteredActiveTask = enteredS2, nowMs = now)
        val updated = list.filterNot { it.id == due.id } + listOfNotNull(chained)
        saveAll(appCtx, updated)
        if (chained != null) {
            WakeAlarm.scheduleUrgentHardware(appCtx, chained.triggerAtMs)
        }
    }

    private fun triggerCrescendoVibration(ctx: Context) {
        runCatching {
            val vib = if (Build.VERSION.SDK_INT >= 31) {
                ctx.getSystemService(VibratorManager::class.java)?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                ctx.getSystemService(Vibrator::class.java)
            } ?: return
            if (!vib.hasVibrator()) return
            if (Build.VERSION.SDK_INT >= 26) {
                val effect = VibrationEffect.createWaveform(
                    HardwareAlarmPolicy.CRESCENDO_TIMINGS_MS,
                    HardwareAlarmPolicy.CRESCENDO_AMPLITUDES,
                    -1,
                )
                vib.vibrate(effect)
            } else {
                @Suppress("DEPRECATION")
                vib.vibrate(HardwareAlarmPolicy.CRESCENDO_TIMINGS_MS, -1)
            }
        }.onFailure { Log.w(TAG, "vibration failed", it) }
    }

    private fun speakFallback(ctx: Context, text: String) {
        val clean = text.trim()
        if (clean.isEmpty()) return
        runCatching {
            val existing = tts
            if (existing != null && ttsReady) {
                existing.speak(clean, TextToSpeech.QUEUE_FLUSH, null, "dafeiyu-urgent-${System.currentTimeMillis()}")
                return
            }
            lateinit var created: TextToSpeech
            created = TextToSpeech(ctx.applicationContext) { status ->
                if (status == TextToSpeech.SUCCESS) {
                    ttsReady = true
                    tts = created
                    runCatching { created.setLanguage(Locale.SIMPLIFIED_CHINESE) }
                    created.speak(clean, TextToSpeech.QUEUE_FLUSH, null, "dafeiyu-urgent-${System.currentTimeMillis()}")
                }
            }
        }.onFailure { Log.w(TAG, "tts fallback failed", it) }
    }
}
