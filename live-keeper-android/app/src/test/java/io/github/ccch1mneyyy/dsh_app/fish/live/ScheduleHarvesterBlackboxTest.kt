package io.github.ccch1mneyyy.dsh_app.fish.live

import io.github.ccch1mneyyy.dsh_app.fish.live.core.BlackboxRun
import io.github.ccch1mneyyy.dsh_app.fish.live.core.BlackboxTraceEntry
import io.github.ccch1mneyyy.dsh_app.fish.live.core.DiagnosticBlackbox
import io.github.ccch1mneyyy.dsh_app.fish.live.core.EmergencyPassOutcome
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveConfig
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveJson
import io.github.ccch1mneyyy.dsh_app.fish.live.core.ReplyHarvester
import io.github.ccch1mneyyy.dsh_app.fish.live.core.ScheduleAndGatePolicy
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ScheduleHarvesterBlackboxTest {

    @Test
    fun scheduleRespectsActiveAndQuietWindows() {
        val cfg = LiveConfig(activeStartMin = 8 * 60, activeEndMin = 22 * 60 + 30, quietEnabled = true, quietStartMin = 12 * 60, quietEndMin = 13 * 60 + 30)
        assertFalse(ScheduleAndGatePolicy.isWithinStrictWindow(7 * 60 + 30, cfg))
        assertTrue(ScheduleAndGatePolicy.isWithinStrictWindow(9 * 60, cfg))
        assertFalse(ScheduleAndGatePolicy.isWithinStrictWindow(12 * 60 + 30, cfg))
        assertTrue(ScheduleAndGatePolicy.isWithinStrictWindow(15 * 60, cfg))
        assertFalse(ScheduleAndGatePolicy.isWithinStrictWindow(23 * 60, cfg))
    }

    @Test
    fun emergencyPassEnforcesDailyCapAndResetsNextDay() {
        var cfg = LiveConfig(emergencyDailyCap = 2, emergencyDurationMin = 10)
        val r1 = ScheduleAndGatePolicy.requestEmergencyPass("2026-12-01", 1000L, cfg) as EmergencyPassOutcome.Granted
        cfg = r1.updatedConfig
        assertEquals(1, r1.remainingToday)

        val r2 = ScheduleAndGatePolicy.requestEmergencyPass("2026-12-01", 1_000_000L, cfg) as EmergencyPassOutcome.Granted
        cfg = r2.updatedConfig
        assertEquals(0, r2.remainingToday)

        val r3 = ScheduleAndGatePolicy.requestEmergencyPass("2026-12-01", 2_000_000L, cfg)
        assertTrue(r3 is EmergencyPassOutcome.Refused)

        val rNextDay = ScheduleAndGatePolicy.requestEmergencyPass("2026-12-02", 3_000_000L, cfg)
        assertTrue(rNextDay is EmergencyPassOutcome.Granted)
    }

    @Test
    fun replyHarvesterExtractsRealBlockAndIgnoresTemplate() {
        val templateNoise = """
            【禁聊体系死命令】
            收口时帮我压成 1 句【脱困落地】卡点：一句话写清到底卡在哪 下一步：离开这里立刻动手的第一个物理动作
        """.trimIndent()
        assertNull(ReplyHarvester.extract(templateNoise))

        val realScreen = """
            Gemini
            【脱困落地】
            卡点：行测资料分析总在估算误差里反复算两遍
            下一步：立刻计时做完第 12–16 题并只保留截位前三位
            发送消息
        """.trimIndent()
        val block = ReplyHarvester.extract(realScreen)
        assertNotNull(block)
        assertEquals("untangle", block!!.kind)
        assertTrue(block.rawText.contains("截位前三位"))
    }

    @Test
    fun blackboxRingBufferCapsAndSerializes() {
        var bb = DiagnosticBlackbox(maxRuns = 2)
        for (i in 1..4) {
            bb = bb.record(
                BlackboxRun(
                    id = "r$i",
                    startedAtWall = i * 1000L,
                    launchMode = "direct_live",
                    ok = i % 2 == 0,
                    finalReason = "reason_$i",
                    durationMs = 1200L,
                    traces = listOf(BlackboxTraceEntry(100L, "CLICK", "ok")),
                ),
            )
        }
        val restored = DiagnosticBlackbox.fromJson(bb.toJson())
        assertEquals(2, restored.runs.size)
        assertEquals("r3", restored.runs[0].id)
        assertEquals("r4", restored.runs[1].id)
    }

    @Test
    fun liveConfigJsonRoundtripPreservesCalibration() {
        val cfg = LiveConfig(liveBtnX = 0.87f, liveBtnY = 0.92f, dropGraceSec = 25, textQuotaRatio = 4)
        val restored = LiveConfig.fromJson(cfg.toJson())
        assertEquals(0.87f, restored.liveBtnX, 0.001f)
        assertEquals(0.92f, restored.liveBtnY, 0.001f)
        assertEquals(25, restored.dropGraceSec)
        assertEquals(4, restored.textQuotaRatio)
        assertTrue(LiveJson.encode(mapOf("ok" to true)).contains("true"))
    }
}
