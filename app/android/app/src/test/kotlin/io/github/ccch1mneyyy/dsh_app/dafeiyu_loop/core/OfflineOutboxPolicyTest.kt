package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OfflineOutboxPolicyTest {
    @Test fun pinnedPathNeverDropsBAndSurfacesExplicitError() {
        assertTrue(OfflineOutboxPolicy.PINNED_OBSIDIAN_VAULT.contains("/sdcard/Documents/obsidian/test/"))
        val missing = OfflineOutboxPolicy.evaluateVaultHealth(exists = false, writable = false)
        assertFalse(missing.mounted)
        assertTrue(missing.error.contains("obsidian"))

        val readOnly = OfflineOutboxPolicy.evaluateVaultHealth(exists = true, writable = false)
        assertTrue(readOnly.mounted)
        assertFalse(readOnly.writable)
        assertTrue(readOnly.error.isNotBlank())

        val ok = OfflineOutboxPolicy.evaluateVaultHealth(exists = true, writable = true)
        assertTrue(ok.mounted && ok.writable)
        assertEquals("", ok.error)
    }

    @Test fun jsonlAndObsidianFormattingAndDedupeAreStable() {
        val jsonLine = OfflineOutboxPolicy.formatOutboxJsonlLine(
            id = "cap-1",
            kind = "thought",
            text = "爷爷转院窗口\n需查医保",
            tags = listOf("医疗", "医疗", "家族"),
            atMs = 1_700_000_000_000L,
        )
        assertTrue(jsonLine.contains("\"id\":\"cap-1\""))
        assertTrue(jsonLine.contains("\\n"))
        assertEquals(
            "- 09:30 [纪事] 晨起完成资料 15 题 #考公",
            OfflineOutboxPolicy.formatObsidianL1Line("chronicle", "晨起完成资料 15 题", listOf("#考公"), "09:30"),
        )
        val deduped = OfflineOutboxPolicy.dedupeByClientId(
            setOf("a"),
            listOf("a" to 1, "b" to 2, "b" to 3, "" to 4),
        )
        assertEquals(listOf("b" to 2), deduped)
    }
}
