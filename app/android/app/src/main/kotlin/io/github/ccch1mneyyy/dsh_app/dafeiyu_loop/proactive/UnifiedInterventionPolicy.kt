package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.proactive

/**
 * 统一主动介入规格（由 /toolkit proactiveQueue 或 Flutter 端构造）：
 * 聚合双鱼汇报/TTS + 下一步必推动作 + 语锚 Gemini Live 一键拉起 + 受控临时放假。
 */
data class UnifiedBriefSpec(
    val id: String,
    val speaker: String = "strategist", // "strategist" | "companion"
    val title: String = "双鱼主动推进汇报",
    val body: String = "",
    val nextStepLabel: String = "立刻开始当前下一步",
    val nextStepTaskId: String = "",
    val mandatory: Boolean = false,
    val allowLiveRelay: Boolean = true,
    val liveTopic: String = "",
    val liveBrief: String = "",
    val requireReply: Boolean = false,
    val speakTts: Boolean = true,
)

/**
 * 纯 JVM 可测：统一主动介入弹窗的展示去重、冷却节流、防绕过放行与受控临时放假校验。
 */
object UnifiedInterventionPolicy {
    const val MIN_COOLDOWN_MS = 90_000L
    const val MIN_HOLIDAY_REASON_CHARS = 6

    fun parseSpec(raw: Any?): UnifiedBriefSpec? {
        val m = raw as? Map<*, *> ?: return null
        val id = (m["id"] as? String)?.trim().orEmpty()
        val body = (m["body"] as? String)?.trim().orEmpty()
        val title = (m["title"] as? String)?.trim()?.takeIf { it.isNotEmpty() }
            ?: (m["headline"] as? String)?.trim().orEmpty()
        if (id.isEmpty() || (body.isEmpty() && title.isEmpty())) return null
        val speakerRaw = (m["speaker"] as? String)?.trim().orEmpty()
        val speaker = when {
            speakerRaw == "companion" || speakerRaw.contains("小鱼") || speakerRaw.contains("鱼丸") -> "companion"
            else -> "strategist"
        }
        val nextStepLabel = (m["nextStepLabel"] as? String)?.trim()?.takeIf { it.isNotEmpty() }
            ?: (m["nextStepTitle"] as? String)?.trim()?.takeIf { it.isNotEmpty() }
            ?: "完成并推进这一步"
        val liveTopic = (m["liveTopic"] as? String)?.trim()?.takeIf { it.isNotEmpty() } ?: title.ifBlank { nextStepLabel }
        return UnifiedBriefSpec(
            id = id,
            speaker = speaker,
            title = title.ifBlank { if (speaker == "companion") "小鱼·鱼丸主动提醒" else "大鱼·鲸澜调度汇报" },
            body = body.ifBlank { title },
            nextStepLabel = nextStepLabel,
            nextStepTaskId = (m["nextStepTaskId"] as? String)?.trim().orEmpty(),
            mandatory = m["mandatory"] == true,
            allowLiveRelay = m["allowLiveRelay"] != false && m["suggestLive"] != false,
            liveTopic = liveTopic,
            liveBrief = (m["liveBrief"] as? String)?.trim()?.takeIf { it.isNotEmpty() } ?: body,
            requireReply = m["requireReply"] == true,
            speakTts = m["speakTts"] != false,
        )
    }

    fun shouldPresent(
        spec: UnifiedBriefSpec?,
        lastShownId: String?,
        lastShownAtMs: Long,
        nowMs: Long,
        holidayActive: Boolean,
        interceptHeld: Boolean = false,
        alreadyShowing: Boolean = false,
    ): Boolean {
        if (spec == null) return false
        if (holidayActive || interceptHeld || alreadyShowing) return false
        if (!lastShownId.isNullOrBlank() && lastShownId == spec.id) return false
        if (lastShownAtMs > 0L && nowMs - lastShownAtMs < MIN_COOLDOWN_MS && !spec.mandatory) return false
        return true
    }

    /**
     * 防绕过闸门：
     * - 非强制汇报随时可退；
     * - 强制推进卡片在「完成下一步」或「已通过真实回复闸门」或「进入受控临时放假」前，禁止直接 Back/点外侧关闭。
     */
    fun canDismissDirectly(
        spec: UnifiedBriefSpec,
        repliedOk: Boolean,
        stepConfirmed: Boolean,
        holidayActive: Boolean,
    ): Boolean {
        if (!spec.mandatory || holidayActive) return true
        if (stepConfirmed) return true
        if (spec.requireReply && repliedOk) return true
        return false
    }

    data class HolidayValidation(val ok: Boolean, val reason: String = "", val error: String = "")

    fun validateHolidayReason(rawReason: String?): HolidayValidation {
        val clean = rawReason?.replace(Regex("""\s+"""), "")?.trim().orEmpty()
        if (clean.length < MIN_HOLIDAY_REASON_CHARS) {
            return HolidayValidation(
                ok = false,
                error = "临时放假需写清至少 $MIN_HOLIDAY_REASON_CHARS 个字的真实原因（防止无意识滑走）",
            )
        }
        return HolidayValidation(ok = true, reason = rawReason?.trim().orEmpty())
    }
}
