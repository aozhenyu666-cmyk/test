package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class HardwareAlarmPolicyTest {
    @Test
    fun dismissingWithoutEnteringActiveTaskChainsFiveMinuteRetry() {
        val initial = PersistedUrgentAlarm(
            id = "alarm-morning-1",
            triggerAtMs = 1_000_000L,
            title = "晨间启动",
            ttsText = "该开始第一步了",
            snoozeCount = 0,
        )
        val encoded = HardwareAlarmPolicy.encodeList(listOf(initial))
        val decoded = HardwareAlarmPolicy.decodeList(encoded)
        assertEquals(1, decoded.size)
        assertEquals(initial, decoded.first())

        val next = HardwareAlarmPolicy.planNextChainAlarm(initial, enteredActiveTask = false, nowMs = 1_010_000L)
        assertNotNull(next)
        assertEquals(1_010_000L + HardwareAlarmPolicy.RETRIGGER_INTERVAL_MS, next!!.triggerAtMs)
        assertEquals(1, next.snoozeCount)

        val cancelled = HardwareAlarmPolicy.planNextChainAlarm(next, enteredActiveTask = true, nowMs = 1_400_000L)
        assertNull("entering S2 active task stops chain alarm", cancelled)
    }

    @Test
    fun crescendoWaveformHasMatchingLengths() {
        assertEquals(HardwareAlarmPolicy.CRESCENDO_TIMINGS_MS.size, HardwareAlarmPolicy.CRESCENDO_AMPLITUDES.size)
        assertTrue(HardwareAlarmPolicy.CRESCENDO_AMPLITUDES.last() == 255)
    }
}
