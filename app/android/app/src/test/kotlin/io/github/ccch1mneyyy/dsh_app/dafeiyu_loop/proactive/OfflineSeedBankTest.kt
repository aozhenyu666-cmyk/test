package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.proactive

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OfflineSeedBankTest {
    @Test fun has18UniqueCivilServiceSeedQuestions() {
        assertEquals(18, OfflineSeedBank.QUESTIONS.size)
        assertEquals(18, OfflineSeedBank.QUESTIONS.map { it.id }.toSet().size)
        assertTrue(OfflineSeedBank.QUESTIONS.all { it.stem.isNotBlank() && it.options.size == 4 && it.answer in listOf("A", "B", "C", "D") })
    }

    @Test fun gradeAndExcludeWorkDeterministically() {
        val q1 = OfflineSeedBank.pickNext()
        assertTrue(OfflineSeedBank.grade(q1.id, q1.answer).correct)
        assertFalse(OfflineSeedBank.grade(q1.id, "Z").correct)
        val q2 = OfflineSeedBank.pickNext(setOf(q1.id))
        assertTrue(q2.id != q1.id)
    }
}
