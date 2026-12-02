package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AcceptanceHmacPolicyTest {
    @Test
    fun generatesAndVerifiesTimeWindowCodesWithinAdjacentWindows() {
        val now = 1_764_691_200_000L
        val taskId = "dag-main-1"
        val code = AcceptanceHmacPolicy.generateCodeAt(taskId, now)
        assertTrue("exact window verifies", AcceptanceHmacPolicy.verifyCode(code, taskId, now))
        assertTrue("adjacent window verifies", AcceptanceHmacPolicy.verifyCode(code, taskId, now + AcceptanceHmacPolicy.WINDOW_MS))
        assertFalse("wrong task fails", AcceptanceHmacPolicy.verifyCode(code, "other-task", now))
        assertFalse("garbage code fails", AcceptanceHmacPolicy.verifyCode("000000", taskId, now + 5 * AcceptanceHmacPolicy.WINDOW_MS))
    }
}
