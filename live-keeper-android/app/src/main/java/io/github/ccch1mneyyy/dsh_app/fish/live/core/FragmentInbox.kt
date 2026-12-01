package io.github.ccch1mneyyy.dsh_app.fish.live.core

data class FragmentItem(
    val id: String,
    val text: String,
    val source: String = "manual",
    val createdAt: Long = 0L,
    val pinned: Boolean = false,
    val status: String = STATUS_OPEN,
    val tags: List<String> = emptyList(),
) {
    fun toMap(): Map<String, Any?> = linkedMapOf(
        "id" to id,
        "text" to text,
        "source" to source,
        "createdAt" to createdAt,
        "pinned" to pinned,
        "status" to status,
        "tags" to tags,
    )

    companion object {
        const val STATUS_OPEN = "open"
        const val STATUS_DONE = "done"

        fun fromMap(m: Map<*, *>): FragmentItem? {
            val id = (m["id"] as? String)?.trim().orEmpty()
            val text = (m["text"] as? String)?.trim().orEmpty()
            if (id.isEmpty() || text.isEmpty()) return null
            val rawStatus = (m["status"] as? String)?.trim().orEmpty()
            val status = if (rawStatus == STATUS_DONE) STATUS_DONE else STATUS_OPEN
            val tags = (m["tags"] as? List<*>)?.mapNotNull { (it as? String)?.trim()?.takeIf { s -> s.isNotEmpty() } }
                ?: emptyList()
            return FragmentItem(
                id = id,
                text = text,
                source = (m["source"] as? String).orEmpty().ifBlank { "manual" },
                createdAt = (m["createdAt"] as? Number)?.toLong() ?: 0L,
                pinned = m["pinned"] == true,
                status = status,
                tags = tags,
            )
        }

        fun encodeList(items: List<FragmentItem>): String = LiveJson.encode(items.map { it.toMap() })

        fun decodeList(json: String): List<FragmentItem> {
            if (json.isBlank()) return emptyList()
            val list = runCatching { LiveJson.parse(json) as? List<*> }.getOrNull() ?: return emptyList()
            return list.mapNotNull { (it as? Map<*, *>)?.let(::fromMap) }
        }
    }
}

data class PackedFragments(
    val bulletText: String,
    val includedIds: List<String>,
    val preview: String,
)

/**
 * 纯本地零算力整理杂乱碎片：去重、清洗空白、置顶优先+最新优先排序、并严格截断在字符预算内。
 */
object FragmentPacker {
    fun normalizeLine(raw: String): String =
        raw.replace('\r', '\n')
            .lines()
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .joinToString(" / ")
            .replace(Regex("\\s+"), " ")
            .trim()

    fun dedupKey(normalized: String): String =
        normalized.lowercase().replace(Regex("[^\\p{L}\\p{N}]+"), "")

    fun splitMessyInput(raw: String, source: String = "import", nowMs: Long = System.currentTimeMillis()): List<FragmentItem> {
        val text = raw.replace("\r\n", "\n").trim()
        if (text.isEmpty()) return emptyList()
        // JSON array/object support
        if (text.startsWith("[") || text.startsWith("{")) {
            val parsed = runCatching { LiveJson.parse(text) }.getOrNull()
            if (parsed is List<*>) {
                val out = ArrayList<FragmentItem>()
                parsed.forEachIndexed { idx, elem ->
                    val str = when (elem) {
                        is String -> elem
                        is Map<*, *> -> (elem["text"] as? String)
                            ?: (elem["content"] as? String)
                            ?: (elem["prompt"] as? String)
                            ?: (elem["title"] as? String)
                            ?: ""
                        else -> ""
                    }.trim()
                    if (str.isNotEmpty()) {
                        out.add(
                            FragmentItem(
                                id = "frag_${nowMs}_${idx}",
                                text = normalizeLine(str).take(400),
                                source = source,
                                createdAt = nowMs + idx,
                            ),
                        )
                    }
                }
                if (out.isNotEmpty()) return out
            }
        }
        // Multi-line / bullet / paragraph messy text: split by blank lines or bullet lines
        val blocks = if (text.contains("\n\n")) {
            text.split(Regex("\\n\\s*\\n+"))
        } else {
            text.lines()
        }
        val out = ArrayList<FragmentItem>()
        val seen = HashSet<String>()
        blocks.forEachIndexed { idx, block ->
            val cleaned = normalizeLine(block.replace(Regex("^[-*•\\d+.、)\\s]+"), ""))
            if (cleaned.length < 2) return@forEachIndexed
            val key = dedupKey(cleaned)
            if (key.isEmpty() || !seen.add(key)) return@forEachIndexed
            out.add(
                FragmentItem(
                    id = "frag_${nowMs}_${idx}",
                    text = cleaned.take(400),
                    source = source,
                    createdAt = nowMs + idx,
                ),
            )
        }
        return out
    }

    fun pack(items: List<FragmentItem>, maxChars: Int = 1400, maxCount: Int = 8): PackedFragments {
        val openSorted = items
            .filter { it.status == FragmentItem.STATUS_OPEN }
            .sortedWith(compareByDescending<FragmentItem> { it.pinned }.thenByDescending { it.createdAt })

        val seen = HashSet<String>()
        val lines = ArrayList<String>()
        val ids = ArrayList<String>()
        var usedChars = 0

        for (item in openSorted) {
            if (lines.size >= maxCount) break
            val clean = normalizeLine(item.text).take(240)
            if (clean.isEmpty()) continue
            val key = dedupKey(clean)
            if (key.isNotEmpty() && !seen.add(key)) continue
            val prefix = if (item.pinned) "${lines.size + 1}. [置顶] " else "${lines.size + 1}. "
            val line = "$prefix$clean"
            if (lines.isNotEmpty() && usedChars + line.length + 1 > maxChars) break
            lines.add(line)
            ids.add(item.id)
            usedChars += line.length + 1
        }

        val bullet = lines.joinToString("\n")
        val preview = lines.firstOrNull()?.take(80).orEmpty()
        return PackedFragments(bulletText = bullet, includedIds = ids, preview = preview)
    }
}

data class BriefTemplate(
    val id: String,
    val name: String,
    val commandBody: String,
) {
    fun toMap(): Map<String, Any?> = linkedMapOf(
        "id" to id,
        "name" to name,
        "commandBody" to commandBody,
    )

    companion object {
        val DEFAULTS = listOf(
            BriefTemplate(
                id = "strict_push",
                name = "严控推进 · 禁聊体系",
                commandBody = """
                    【禁聊体系死命令】
                    严禁聊方法论、情绪安慰或自建体系！读完只回「收到，直接开始」，每次仅说 1–2 句口语直接出招。
                    【规则】
                    1. 先盯着下面第 1 条靶子直接向我提问或追问错因，我没说出关键前提/反例绝不放过；
                    2. 若我发呆或敷衍（差不多/还行），立刻打回并让我改用「变更1个要素预测结果」口头回答；
                    3. 收口时帮我压成 1 句【脱困落地】卡点 + 下一步物理动作；
                    4. 我做题/考试时会长时间保持沉默，听到「继续静默监考/保持在线」时只简短回「在」并继续安静盯盘，不要主动挂断。
                """.trimIndent(),
            ),
            BriefTemplate(
                id = "l0_rest",
                name = "L0 休息解闷 · 变更要素",
                commandBody = """
                    【L0 休息解闷模式】
                    严禁布置学习任务、严禁催进度或掏错题！
                    只挑下面 1 条碎片或生活趣事，用「变更 1 个要素猜后续结果」和我轻松过招 1-2 句；我说想歇着立刻安静收住。
                """.trimIndent(),
            ),
            BriefTemplate(
                id = "text_council",
                name = "限时文本议事 · 结构拆解",
                commandBody = """
                    【限时文本议事窗】
                    只做结构化拆解与结论压缩，不闲聊！
                    请把下面零碎材料压成：① 1 句话核心因果；② 最脆弱的 1 个前提；③ 今天立刻可做的 1 个最小验证动作，结束提醒我切回 Live。
                """.trimIndent(),
            ),
        )

        fun encodeList(list: List<BriefTemplate>): String = LiveJson.encode(list.map { it.toMap() })

        fun decodeList(json: String): List<BriefTemplate> {
            if (json.isBlank()) return DEFAULTS
            val parsed = runCatching { LiveJson.parse(json) as? List<*> }.getOrNull() ?: return DEFAULTS
            val out = parsed.mapNotNull { raw ->
                val m = raw as? Map<*, *> ?: return@mapNotNull null
                val id = (m["id"] as? String)?.trim().orEmpty()
                val name = (m["name"] as? String)?.trim().orEmpty()
                val body = (m["commandBody"] as? String)?.trim().orEmpty()
                if (id.isEmpty() || body.isEmpty()) null else BriefTemplate(id, name.ifBlank { id }, body)
            }
            return if (out.isEmpty()) DEFAULTS else out
        }
    }
}

data class ThinkingScalpel(val id: String, val name: String, val prompt: String)

object BriefBuilder {
    val SCALPELS = listOf(
        ThinkingScalpel("compress", "① 精简压缩", "把刚才这句砍掉修饰，压成「对象 + 核心因果 + 边界」（≤25字）"),
        ThinkingScalpel("predict", "② 前向预判", "看答案/决定前，先口述出题人或对方下一步最可能怎么埋坑"),
        ThinkingScalpel("perturb", "③ 变更要素预测结果", "其余条件锁死，只改 1 个关键数字/成本/规则，结果怎么偏？中间传导几步？"),
        ThinkingScalpel("analogy", "④ 同构联想", "挂钩 1 个你经历过的旧事，说出「1 个相同机制 + 1 个失效边界」"),
        ThinkingScalpel("premise", "⑤ 破前提", "刚才这句话藏了哪 1 个未经证明的脆弱假设或缺失分母？"),
        ThinkingScalpel("tree", "⑥ IF-THEN 挂树", "直接口述成：IF [具体特征] -> THEN [优先动作]，代替之前哪条旧习惯？"),
        ThinkingScalpel("feynman", "⑦ 费曼大白话", "不准用术语，用 3 句菜市场大白话把刚才的结论讲通"),
    )

    fun build(
        template: BriefTemplate,
        packed: PackedFragments,
        extraCommand: String = "",
        checkMode: String = LiveCheckMode.ANY_LIVE,
        maxChars: Int = 2400,
    ): String {
        val parts = ArrayList<String>(4)
        parts.add(template.commandBody.trim())
        if (checkMode != LiveCheckMode.ANY_LIVE) {
            parts.add("【视觉盯盘要求】${LiveCheckMode.label(checkMode)}：先看清我共享的画面或摄像头再提问。")
        }
        val extra = extraCommand.trim()
        if (extra.isNotEmpty()) {
            parts.add("【本轮额外命令】\n$extra")
        }
        if (packed.bulletText.isNotEmpty()) {
            parts.add("【当下碎片靶子（从第1条开始）】\n${packed.bulletText}")
        } else {
            parts.add("【当下碎片靶子】当前投喂仓为空，先用 1 句问我此刻坐在屏幕前具体卡在哪件事上。")
        }
        return parts.joinToString("\n\n").take(maxChars)
    }
}
