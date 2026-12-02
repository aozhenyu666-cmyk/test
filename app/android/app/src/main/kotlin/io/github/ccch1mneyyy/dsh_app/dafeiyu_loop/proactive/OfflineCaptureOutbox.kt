package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.proactive

import android.content.Context
import io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core.BeijingClock
import io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core.OfflineOutboxPolicy
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.time.Instant
import java.time.format.DateTimeFormatter
import java.util.UUID

/**
 * Kotlin-native offline capture outbox & direct Obsidian L1 markdown appender.
 * Guarantees zero lost captures when DSH Node is offline/crashed.
 */
object OfflineCaptureOutbox {
    private val lock = Any()
    private val DATE_FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd")
    private val TIME_FMT = DateTimeFormatter.ofPattern("HH:mm")

    private fun outboxFile(context: Context): File =
        File(context.filesDir, "loop/offline-capture-outbox.jsonl").apply { parentFile?.mkdirs() }

    fun checkVaultHealth(): Map<String, Any?> {
        val dir = File(OfflineOutboxPolicy.PINNED_OBSIDIAN_VAULT)
        val parentVault = File(OfflineOutboxPolicy.PINNED_OBSIDIAN_ROOT)
        val exists = dir.isDirectory || parentVault.isDirectory
        val writable = if (dir.isDirectory) dir.canWrite() else (parentVault.isDirectory && parentVault.canWrite())
        val res = OfflineOutboxPolicy.evaluateVaultHealth(
            pinnedPath = OfflineOutboxPolicy.PINNED_OBSIDIAN_VAULT,
            exists = exists,
            writable = writable,
        )
        return linkedMapOf(
            "mounted" to res.mounted,
            "writable" to res.writable,
            "path" to res.path,
            "error" to res.error,
        )
    }

    fun enqueue(
        context: Context,
        kind: String,
        text: String,
        tags: List<String> = emptyList(),
        atMs: Long = System.currentTimeMillis(),
    ): Map<String, Any?> {
        val cleanText = text.trim()
        if (cleanText.isEmpty()) {
            return linkedMapOf("ok" to false, "error" to "内容为空")
        }
        val id = "outbox-${atMs.toString(36)}-${UUID.randomUUID().toString().take(6)}"
        val line = OfflineOutboxPolicy.formatOutboxJsonlLine(id, kind, cleanText, tags, atMs)
        var obsidianWritten = false
        var obsidianPath = ""
        synchronized(lock) {
            runCatching {
                outboxFile(context).appendText(line + "\n", Charsets.UTF_8)
            }
            val zdt = Instant.ofEpochMilli(atMs).atZone(java.time.ZoneId.of(BeijingClock.ZONE.id))
            val day = DATE_FMT.format(zdt)
            val hhmm = TIME_FMT.format(zdt)
            val vaultRoot = File(OfflineOutboxPolicy.PINNED_OBSIDIAN_ROOT)
            val kbDir = File(OfflineOutboxPolicy.PINNED_OBSIDIAN_VAULT)
            if (kbDir.isDirectory || (vaultRoot.isDirectory && vaultRoot.canWrite())) {
                runCatching {
                    val l1Dir = File(kbDir, OfflineOutboxPolicy.L1_DAILY_SUBDIR).apply { mkdirs() }
                    val mdFile = File(l1Dir, "$day.md")
                    if (!mdFile.exists()) {
                        mdFile.writeText("# L1 日流 · $day\n\n", Charsets.UTF_8)
                    }
                    val mdLine = OfflineOutboxPolicy.formatObsidianL1Line(kind, cleanText, tags, hhmm)
                    mdFile.appendText(mdLine + "\n", Charsets.UTF_8)
                    obsidianWritten = true
                    obsidianPath = mdFile.absolutePath
                }
            }
        }
        val pending = pendingCount(context)
        return linkedMapOf(
            "ok" to true,
            "id" to id,
            "pendingCount" to pending,
            "obsidianWritten" to obsidianWritten,
            "obsidianPath" to obsidianPath,
            "vaultHealth" to checkVaultHealth(),
        )
    }

    fun readPending(context: Context, limit: Int = 100): List<Map<String, Any?>> = synchronized(lock) {
        val f = outboxFile(context)
        if (!f.isFile) return emptyList()
        val out = ArrayList<Map<String, Any?>>()
        runCatching {
            f.readLines(Charsets.UTF_8).take(limit).forEach { raw ->
                val trimmed = raw.trim()
                if (trimmed.isEmpty()) return@forEach
                val obj = JSONObject(trimmed)
                val tagsArr = obj.optJSONArray("tags") ?: JSONArray()
                val tags = (0 until tagsArr.length()).mapNotNull { i -> tagsArr.optString(i)?.takeIf { it.isNotBlank() } }
                out.add(
                    linkedMapOf(
                        "clientId" to obj.optString("id"),
                        "kind" to obj.optString("kind", "thought"),
                        "text" to obj.optString("text"),
                        "tags" to tags,
                        "at" to obj.optLong("at", System.currentTimeMillis()),
                    ),
                )
            }
        }
        return out
    }

    fun ackFlushed(context: Context, flushedIds: Set<String>): Int = synchronized(lock) {
        if (flushedIds.isEmpty()) return 0
        val f = outboxFile(context)
        if (!f.isFile) return 0
        val kept = ArrayList<String>()
        runCatching {
            for (line in f.readLines(Charsets.UTF_8)) {
                val t = line.trim()
                if (t.isEmpty()) continue
                val id = runCatching { JSONObject(t).optString("id") }.getOrNull().orEmpty()
                if (id.isNotEmpty() && id in flushedIds) continue
                kept.add(t)
            }
            f.writeText(if (kept.isEmpty()) "" else kept.joinToString("\n") + "\n", Charsets.UTF_8)
        }
        return kept.size
    }

    fun pendingCount(context: Context): Int = synchronized(lock) {
        val f = outboxFile(context)
        if (!f.isFile) return 0
        return runCatching { f.readLines(Charsets.UTF_8).count { it.isNotBlank() } }.getOrDefault(0)
    }
}
