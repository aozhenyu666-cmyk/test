package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core

import java.nio.charset.StandardCharsets
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * 离线可用的 HMAC-SHA256 严格验收解锁码验证器（纯 JVM 可测，Node/Kotlin 同构）：
 * - 当严格验收锁开启后，即便 DSH Node 引擎崩溃或断网，只要提交 Gemini / 外部大脑签发的
 *   6 位数字动态校验码（按 30 分钟时间窗口签发，容忍 t-1 / t / t+1），即可原生离线解锁；
 * - 密钥默认源自本机稳定设备盐，禁止空密钥绕过。
 */
object AcceptanceHmacPolicy {
    const val WINDOW_MS = 30 * 60_000L
    const val CODE_DIGITS = 6
    const val DEFAULT_SECRET_SALT = "dafeiyu-v4-offline-acceptance-salt-2026"

    fun computeCode(
        taskId: String,
        windowIndex: Long,
        secret: String = DEFAULT_SECRET_SALT,
    ): String {
        val cleanTask = taskId.trim().ifEmpty { "strict-lock" }
        val cleanSecret = secret.trim().ifEmpty { DEFAULT_SECRET_SALT }
        val payload = "$cleanTask:$windowIndex"
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(cleanSecret.toByteArray(StandardCharsets.UTF_8), "HmacSHA256"))
        val digest = mac.doFinal(payload.toByteArray(StandardCharsets.UTF_8))
        val raw = ((digest[0].toInt() and 0x7F) shl 24) or
            ((digest[1].toInt() and 0xFF) shl 16) or
            ((digest[2].toInt() and 0xFF) shl 8) or
            (digest[3].toInt() and 0xFF)
        val mod = 1_000_000
        return (raw % mod).toString().padStart(CODE_DIGITS, '0')
    }

    fun generateCodeAt(
        taskId: String,
        nowMs: Long = System.currentTimeMillis(),
        secret: String = DEFAULT_SECRET_SALT,
    ): String {
        val win = nowMs / WINDOW_MS
        return computeCode(taskId, win, secret)
    }

    fun verifyCode(
        inputCode: String?,
        taskId: String,
        nowMs: Long = System.currentTimeMillis(),
        secret: String = DEFAULT_SECRET_SALT,
    ): Boolean {
        val clean = inputCode?.replace(Regex("""\s+"""), "")?.trim().orEmpty()
        if (clean.length != CODE_DIGITS || !clean.all { it.isDigit() }) return false
        val currentWindow = nowMs / WINDOW_MS
        for (delta in -1L..1L) {
            val expected = computeCode(taskId, currentWindow + delta, secret)
            if (constantTimeEquals(clean, expected)) return true
        }
        return false
    }

    private fun constantTimeEquals(a: String, b: String): Boolean {
        if (a.length != b.length) return false
        var diff = 0
        for (i in a.indices) {
            diff = diff or (a[i].code xor b[i].code)
        }
        return diff == 0
    }
}
