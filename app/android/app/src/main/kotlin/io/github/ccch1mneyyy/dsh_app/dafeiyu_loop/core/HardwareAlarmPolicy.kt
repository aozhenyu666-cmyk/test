package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core

import org.json.JSONArray
import org.json.JSONObject

/**
 * 硬件级强唤醒闹钟与连环重震策略（纯 JVM 可测）：
 * 1) 固定时段未启动 / 验收锁期间息屏搁置超阈值，必须落入持久化强闹钟槽；
 * 2) 渐强震动波形 + TTS 口头播报；
 * 3) 若用户仅划掉闹钟而未进入 S2 专注/正事轨道，每 5 分钟自动连环重震，直到真入轨。
 */
data class PersistedUrgentAlarm(
    val id: String,
    val triggerAtMs: Long,
    val title: String,
    val ttsText: String,
    val snoozeCount: Int = 0,
    val dismissedAtMs: Long = 0L,
    val active: Boolean = true,
) {
    fun toJson(): JSONObject = JSONObject()
        .put("id", id)
        .put("triggerAtMs", triggerAtMs)
        .put("title", title)
        .put("ttsText", ttsText)
        .put("snoozeCount", snoozeCount)
        .put("dismissedAtMs", dismissedAtMs)
        .put("active", active)

    companion object {
        fun fromJson(obj: JSONObject?): PersistedUrgentAlarm? {
            if (obj == null) return null
            val id = obj.optString("id").trim()
            val at = obj.optLong("triggerAtMs", 0L)
            if (id.isEmpty() || at <= 0L) return null
            return PersistedUrgentAlarm(
                id = id,
                triggerAtMs = at,
                title = obj.optString("title", "大肥鱼强唤醒"),
                ttsText = obj.optString("ttsText", "到点了，请立刻进入当前唯一主线任务"),
                snoozeCount = obj.optInt("snoozeCount", 0),
                dismissedAtMs = obj.optLong("dismissedAtMs", 0L),
                active = obj.optBoolean("active", true),
            )
        }
    }
}

object HardwareAlarmPolicy {
    const val RETRIGGER_INTERVAL_MS = 5 * 60_000L
    const val MAX_CHAIN_RETRIES = 12

    /** 渐强震动波形（毫秒：停-震交替，振幅随阶段拉高）。 */
    val CRESCENDO_TIMINGS_MS: LongArray = longArrayOf(
        0L, 280L, 180L, 420L, 160L, 620L, 140L, 850L, 140L, 1000L,
    )
    val CRESCENDO_AMPLITUDES: IntArray = intArrayOf(
        0, 90, 0, 140, 0, 195, 0, 235, 0, 255,
    )

    fun encodeList(alarms: List<PersistedUrgentAlarm>): String {
        val arr = JSONArray()
        for (a in alarms) arr.put(a.toJson())
        return arr.toString()
    }

    fun decodeList(raw: String?): List<PersistedUrgentAlarm> {
        if (raw.isNullOrBlank()) return emptyList()
        return runCatching {
            val arr = JSONArray(raw)
            buildList(arr.length()) {
                for (i in 0 until arr.length()) {
                    PersistedUrgentAlarm.fromJson(arr.optJSONObject(i))?.let(::add)
                }
            }
        }.getOrDefault(emptyList())
    }

    /** 若用户仅划掉闹钟且尚未进入 S2 专注/工作轨，则排定 5 分钟后连环重震。 */
    fun planNextChainAlarm(
        alarm: PersistedUrgentAlarm,
        enteredActiveTask: Boolean,
        nowMs: Long,
    ): PersistedUrgentAlarm? {
        if (!alarm.active || enteredActiveTask) return null
        if (alarm.snoozeCount >= MAX_CHAIN_RETRIES) return null
        return alarm.copy(
            triggerAtMs = nowMs + RETRIGGER_INTERVAL_MS,
            snoozeCount = alarm.snoozeCount + 1,
            dismissedAtMs = nowMs,
            active = true,
        )
    }

    /** 设备重启或恢复后挑选最近需要上闹钟的时间戳。 */
    fun earliestPendingTrigger(alarms: List<PersistedUrgentAlarm>, nowMs: Long): PersistedUrgentAlarm? =
        alarms.filter { it.active && it.triggerAtMs >= nowMs - RETRIGGER_INTERVAL_MS }
            .minByOrNull { it.triggerAtMs }
}
