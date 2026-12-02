package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core

/**
 * Pure JVM policy for offline capture outbox & pinned Obsidian vault health.
 * Zero silent fallback to hidden directories: unmounted vault must surface explicit warning.
 */
object OfflineOutboxPolicy {
    const val PINNED_OBSIDIAN_VAULT = "/sdcard/Documents/obsidian/test/大肥鱼"
    const val PINNED_OBSIDIAN_ROOT = "/sdcard/Documents/obsidian/test"
    const val L1_DAILY_SUBDIR = "L1_日流"

    data class VaultHealthResult(
        val mounted: Boolean,
        val writable: Boolean,
        val path: String,
        val error: String,
    )

    private fun escapeJson(s: String): String = buildString(s.length + 8) {
        for (ch in s) {
            when (ch) {
                '\\' -> append("\\\\")
                '"' -> append("\\\"")
                '\n' -> append("\\n")
                '\r' -> append("\\r")
                '\t' -> append("\\t")
                else -> append(ch)
            }
        }
    }

    fun formatOutboxJsonlLine(
        id: String,
        kind: String,
        text: String,
        tags: List<String>,
        atMs: Long,
    ): String {
        val cleanKind = kind.trim().ifEmpty { "thought" }.take(32)
        val cleanText = text.trim().take(2000)
        val cleanTags = tags.map { it.trim().take(32) }.filter { it.isNotEmpty() }.distinct()
        val tagsJson = cleanTags.joinToString(",") { "\"${escapeJson(it)}\"" }
        return "{\"id\":\"${escapeJson(id)}\",\"kind\":\"${escapeJson(cleanKind)}\",\"text\":\"${escapeJson(cleanText)}\",\"tags\":[$tagsJson],\"at\":$atMs}"
    }

    fun formatObsidianL1Line(
        kind: String,
        text: String,
        tags: List<String>,
        hhmm: String,
    ): String {
        val label = when (kind.trim()) {
            "chronicle" -> "纪事"
            "raw" -> "素材"
            "chore" -> "杂事"
            "mainline" -> "主线"
            "retro_log" -> "事后补录"
            else -> "想法"
        }
        val tagSuffix = tags.map { it.trim().removePrefix("#") }
            .filter { it.isNotEmpty() }
            .distinct()
            .joinToString(" ") { "#$it" }
        val cleanText = text.replace('\r', ' ').replace('\n', ' ').trim()
        return if (tagSuffix.isNotEmpty()) {
            "- $hhmm [$label] $cleanText $tagSuffix"
        } else {
            "- $hhmm [$label] $cleanText"
        }
    }

    fun <T> dedupeByClientId(existingIds: Set<String>, incoming: List<Pair<String, T>>): List<Pair<String, T>> {
        val seen = HashSet(existingIds)
        val out = ArrayList<Pair<String, T>>()
        for (entry in incoming) {
            if (entry.first.isBlank() || !seen.add(entry.first)) continue
            out.add(entry)
        }
        return out
    }

    fun evaluateVaultHealth(
        pinnedPath: String = PINNED_OBSIDIAN_VAULT,
        exists: Boolean,
        writable: Boolean,
    ): VaultHealthResult {
        if (!exists) {
            return VaultHealthResult(
                mounted = false,
                writable = false,
                path = pinnedPath,
                error = "Obsidian 主库路径未挂载或不存在：$pinnedPath（请开启所有文件访问权限并确认文件夹拼写为 obsidian）",
            )
        }
        if (!writable) {
            return VaultHealthResult(
                mounted = true,
                writable = false,
                path = pinnedPath,
                error = "Obsidian 主库存在但不可写：$pinnedPath（离线捕获暂存原生 Outbox）",
            )
        }
        return VaultHealthResult(
            mounted = true,
            writable = true,
            path = pinnedPath,
            error = "",
        )
    }
}
