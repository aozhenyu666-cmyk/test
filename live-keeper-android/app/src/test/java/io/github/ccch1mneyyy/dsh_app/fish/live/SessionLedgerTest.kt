package io.github.ccch1mneyyy.dsh_app.fish.live

import io.github.ccch1mneyyy.dsh_app.fish.live.core.SessionLedger
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SessionLedgerTest {

    @Test
    fun accruesEffectiveAndMutedSeparatelyAndEarnsThreeToOneQuota() {
        var ledger = SessionLedger().withPendingFeed(listOf("f1"), "1. 复习逻辑")
        repeat(5) { idx ->
            ledger = ledger.onTickOnline(
                day = "2026-12-01",
                nowWall = 1_000L + idx * 2_000L,
                addEffectiveSec = 2,
                addMutedPausedSec = 0,
                modeKind = "voice",
                textQuotaRatio = 3,
            )
        }
        // Total effective = 10s -> 10 / 3 = 3s earned text quota
        ledger = ledger.onTickOnline(
            day = "2026-12-01",
            nowWall = 12_000L,
            addEffectiveSec = 0,
            addMutedPausedSec = 4,
            modeKind = "voice",
            textQuotaRatio = 3,
        )
        val sum = ledger.summaryFor("2026-12-01")
        assertEquals(10, sum.totalEffectiveSec)
        assertEquals(4, sum.totalMutedPausedSec)
        assertEquals(10, sum.longestStreakSec)
        assertEquals(3, sum.earnedTextSec)
        assertEquals(3, sum.remainingTextSec)
    }

    @Test
    fun endSessionTracksEarlyBailoutAndClosingNoteAndRoundtripsJson() {
        var ledger = SessionLedger()
        ledger = ledger.onTickOnline("2026-12-01", 1000L, 20, 0, "screen_share", 3)
        val (afterEnd, record) = ledger.endSessionIfNeeded(21_000L, dropReason = "manual_stop", earlyBailoutThresholdSec = 45)
        assertNotNull(record)
        assertEquals(1, afterEnd.summaryFor("2026-12-01").sessionCount)
        assertEquals(1, afterEnd.summaryFor("2026-12-01").earlyBailoutCount)

        val withNote = afterEnd.attachClosingNote(record!!.id, "【脱困落地】卡点：混淆他因", resolvedCount = 1)
        val decoded = SessionLedger.fromJson(withNote.toJson())
        assertEquals(1, decoded.sessions.size)
        assertEquals("【脱困落地】卡点：混淆他因", decoded.sessions.first().closingNote)
        assertEquals(1, decoded.sessions.first().resolvedCount)
    }

    @Test
    fun exportMarkdownIncludesObsidianFrontmatterAndDetails() {
        var ledger = SessionLedger().withPendingFeed(listOf("f1"), "练判断推理")
        ledger = ledger.onTickOnline("2026-12-01", 10_000L, 180, 0, "voice", 3)
        val (doneLedger, rec) = ledger.endSessionIfNeeded(190_000L, "finished")
        val finalLedger = doneLedger.attachClosingNote(rec!!.id, "已搞定2道削弱题")
        val md = SessionLedger.exportMarkdown(
            day = "2026-12-01",
            summary = finalLedger.summaryFor("2026-12-01"),
            sessionsForDay = finalLedger.sessions,
        ) { "10:00" }
        assertTrue(md.contains("category: live_ledger"))
        assertTrue(md.contains("3m 0s"))
        assertTrue(md.contains("练判断推理"))
        assertTrue(md.contains("已搞定2道削弱题"))
    }

    @Test
    fun sub15SecondFlickerSessionIsRolledBackAndPullCountPersists() {
        var ledger = SessionLedger()
        ledger = ledger.onTickOnline("2026-12-04", 1_000L, 4, 0, "camera", 3)
        val (rolledBack, rec1) = ledger.endSessionIfNeeded(5_000L, dropReason = "false_camera", minValidSessionSec = 15)
        assertNull(rec1)
        val sum1 = rolledBack.summaryFor("2026-12-04")
        assertEquals(0, sum1.totalEffectiveSec)
        assertEquals(0, sum1.longestStreakSec)
        assertEquals(0, sum1.sessionCount)
        assertEquals(0, sum1.dropCount)

        val withPull = rolledBack.recordPullOrLock("2026-12-04").recordPullOrLock("2026-12-04")
        val decoded = SessionLedger.fromJson(withPull.toJson())
        assertEquals(2, decoded.summaryFor("2026-12-04").pullCount)
    }
}
