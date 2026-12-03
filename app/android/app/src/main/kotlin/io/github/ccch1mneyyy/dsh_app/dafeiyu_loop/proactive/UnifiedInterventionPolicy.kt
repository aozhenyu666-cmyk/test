package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.proactive

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

data class QuickActionSpec(
    val id: String,
    val label: String,
    val action: String,
    val payload: String = "",
)

/**
 * 统一主动介入规格（由 /toolkit next_target_card / proactiveQueue 或 Flutter 端构造）：
 * 聚合双鱼汇报/TTS + 具体视觉靶子 + 1 秒快捷决策 + Gemini 文字深思 / 语锚 Live 双出口 + 实时对话。
 */
data class UnifiedBriefSpec(
    val id: String,
    val speaker: String = "strategist", // "strategist" | "companion" | "scheduler"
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
    val kind: String = "brief",
    val trigger: String = "queue",
    val targetPkg: String = "",
    val allowGeminiText: Boolean = true,
    val geminiTextPrompt: String = "",
    val quickActions: List<QuickActionSpec> = emptyList(),
    val energyLevel: String = "normal",
)

/**
 * 纯 JVM 可测：统一主动介入弹窗的展示去重、冷却节流、防绕过放行与受控临时放假校验。
 */
object UnifiedInterventionPolicy {
    const val MIN_COOLDOWN_MS = 90_000L
    const val MIN_HOLIDAY_REASON_CHARS = 6

    private fun parseQuickActions(raw: Any?): List<QuickActionSpec> {
        val list = raw as? List<*> ?: return emptyList()
        return list.mapNotNull { item ->
            val m = item as? Map<*, *> ?: return@mapNotNull null
            val label = (m["label"] as? String)?.trim().orEmpty()
            val action = (m["action"] as? String)?.trim().orEmpty()
            if (label.isEmpty() || action.isEmpty()) return@mapNotNull null
            QuickActionSpec(
                id = (m["id"] as? String)?.trim()?.takeIf { it.isNotEmpty() } ?: action,
                label = label,
                action = action,
                payload = (m["payload"] as? String)?.trim().orEmpty(),
            )
        }.take(3)
    }

    fun parseSpec(raw: Any?): UnifiedBriefSpec? {
        val m = raw as? Map<*, *> ?: return null
        val id = (m["id"] as? String)?.trim().orEmpty()
        val body = (m["body"] as? String)?.trim().orEmpty()
        val title = (m["title"] as? String)?.trim()?.takeIf { it.isNotEmpty() }
            ?: (m["headline"] as? String)?.trim().orEmpty()
        if (id.isEmpty() || (body.isEmpty() && title.isEmpty())) return null
        val speakerRaw = (m["speaker"] as? String)?.trim().orEmpty()
        val speaker = when {
            speakerRaw == "scheduler" || speakerRaw.contains("调度") -> "scheduler"
            speakerRaw == "companion" || speakerRaw.contains("小鱼") || speakerRaw.contains("鱼丸") -> "companion"
            else -> "strategist"
        }
        val nextStepLabel = (m["nextStepLabel"] as? String)?.trim()?.takeIf { it.isNotEmpty() }
            ?: (m["nextStepTitle"] as? String)?.trim()?.takeIf { it.isNotEmpty() }
            ?: "完成并推进这一步"
        val liveTopic = (m["liveTopic"] as? String)?.trim()?.takeIf { it.isNotEmpty() } ?: title.ifBlank { nextStepLabel }
        val energyRaw = (m["energyLevel"] as? String)?.trim()?.lowercase().orEmpty()
        val energyLevel = if (energyRaw in setOf("high", "normal", "low")) energyRaw else "normal"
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
            kind = (m["kind"] as? String)?.trim()?.takeIf { it.isNotEmpty() } ?: "brief",
            trigger = (m["trigger"] as? String)?.trim()?.takeIf { it.isNotEmpty() } ?: "queue",
            targetPkg = (m["targetPkg"] as? String)?.trim().orEmpty(),
            allowGeminiText = m["allowGeminiText"] != false,
            geminiTextPrompt = (m["geminiTextPrompt"] as? String)?.trim().orEmpty(),
            quickActions = parseQuickActions(m["quickActions"]),
            energyLevel = energyLevel,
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

/**
 * 纯 JVM 可测：4 大系统级主动触发锚点门禁 + 民生永久豁免 + 冷却防疲劳 + Native-First 离线靶子兜底。
 */
object ProactiveTriggerGate {
    const val DEFAULT_UNLOCK_COOLDOWN_MS = 30 * 60_000L
    const val FUN_INTERCEPT_COOLDOWN_MS = 5 * 60_000L
    const val RESTLESS_COOLDOWN_MS = 15 * 60_000L
    const val RESTLESS_WINDOW_MS = 90_000L
    const val RESTLESS_SWITCH_THRESHOLD = 4

    private val SHANGHAI_ZONE = ZoneId.of("Asia/Shanghai")
    private val YMD_FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd")

    private val LIVELIHOOD_PREFIXES = listOf(
        "com.android.phone",
        "com.android.dialer",
        "com.android.server.telecom",
        "com.android.mms",
        "com.android.messaging",
        "com.android.contacts",
        "com.android.camera",
        "com.android.settings",
        "com.android.systemui",
        "com.tencent.mm",
        "com.tencent.mobileqq",
        "com.eg.android.AlipayGphone",
        "com.autonavi.minimap",
        "com.baidu.BaiduMap",
        "com.sdu.didi.psnger",
        "io.github.ccch1mneyyy.dsh_app.fish.live",
    )

    private val LIVELIHOOD_KEYWORDS = listOf(
        "dialer", "telecom", "mms", "messaging", "camera", "inputmethod", "ime", "keyboard",
        "gov", "hospital", "medical", "medicare", "12306", "bank",
    )

    private val FUN_PACKAGES = setOf(
        "tv.danmaku.bili",
        "com.bilibili.app.in",
        "com.ss.android.ugc.aweme",
        "com.ss.android.ugc.aweme.lite",
        "com.smile.gifmaker",
        "com.xingin.xhs",
        "com.zhihu.android",
        "com.sina.weibo",
        "com.qiyi.video",
        "com.youku.phone",
        "com.tencent.qqlive",
        "com.taptap",
        "com.miHoYo.Yuanshen",
        "com.miHoYo.hkrpg",
    )

    private val FUN_KEYWORDS = listOf(
        "bilibili", "danmaku", "douyin", "aweme", "kuaishou", "gifmaker",
        "zhihu", "weibo", "iqiyi", "youku", "qqlive", "taptap", "mihoyo", "game",
    )

    fun isLivelihoodExempt(pkg: String?, selfPkg: String = ""): Boolean {
        val clean = pkg?.trim().orEmpty()
        if (clean.isEmpty()) return false
        if (selfPkg.isNotBlank() && clean == selfPkg) return true
        if (LIVELIHOOD_PREFIXES.any { clean == it || clean.startsWith("$it.") }) return true
        val lower = clean.lowercase()
        return LIVELIHOOD_KEYWORDS.any { lower.contains(it) }
    }

    fun isFunPackage(pkg: String?): Boolean {
        val clean = pkg?.trim().orEmpty()
        if (clean.isEmpty()) return false
        if (clean in FUN_PACKAGES) return true
        val lower = clean.lowercase()
        return FUN_KEYWORDS.any { lower.contains(it) }
    }

    fun shanghaiDay(nowMs: Long): String =
        Instant.ofEpochMilli(nowMs).atZone(SHANGHAI_ZONE).format(YMD_FMT)

    fun shanghaiMinuteOfDay(nowMs: Long): Int {
        val zdt = Instant.ofEpochMilli(nowMs).atZone(SHANGHAI_ZONE)
        return zdt.hour * 60 + zdt.minute
    }

    fun isNightSilence(nowMs: Long): Boolean {
        val mod = shanghaiMinuteOfDay(nowMs)
        return mod < 7 * 60 || mod >= 23 * 60
    }

    fun isNightlyReviewWindow(nowMs: Long): Boolean {
        val mod = shanghaiMinuteOfDay(nowMs)
        return mod in (21 * 60 + 30)..(22 * 60 + 15)
    }

    fun shouldFireTrigger(
        trigger: String,
        nowMs: Long,
        frontPkg: String?,
        selfPkg: String,
        interceptHeld: Boolean,
        liveOnline: Boolean,
        holidayActive: Boolean,
        targetedPassActive: Boolean,
        emergencyActive: Boolean,
        alreadyShowing: Boolean,
        lastUnlockShownAtMs: Long,
        lastFunShownAtMs: Long,
        lastRestlessShownAtMs: Long,
        lastNightlyDay: String,
        unlockCooldownMs: Long = DEFAULT_UNLOCK_COOLDOWN_MS,
        manual: Boolean = false,
    ): Boolean {
        if (interceptHeld || alreadyShowing) return false
        if (manual) return true
        if (liveOnline || holidayActive || targetedPassActive || emergencyActive) return false
        if (trigger != "alarm" && isLivelihoodExempt(frontPkg, selfPkg)) return false
        if (trigger != "alarm" && isNightSilence(nowMs)) return false
        return when (trigger) {
            "unlock" -> lastUnlockShownAtMs <= 0L || nowMs - lastUnlockShownAtMs >= unlockCooldownMs.coerceIn(60_000L, 180 * 60_000L)
            "fun_intercept" -> isFunPackage(frontPkg) && (lastFunShownAtMs <= 0L || nowMs - lastFunShownAtMs >= FUN_INTERCEPT_COOLDOWN_MS)
            "restless" -> lastRestlessShownAtMs <= 0L || nowMs - lastRestlessShownAtMs >= RESTLESS_COOLDOWN_MS
            "nightly_review" -> isNightlyReviewWindow(nowMs) && shanghaiDay(nowMs) != lastNightlyDay
            "alarm", "post_live" -> true
            else -> true
        }
    }

    fun buildGeminiTextBrief(spec: UnifiedBriefSpec): String {
        if (spec.geminiTextPrompt.isNotBlank()) return spec.geminiTextPrompt.take(300)
        val energyText = when (spec.energyLevel) {
            "high" -> "高能"
            "low" -> "残血低电量"
            else -> "常规"
        }
        return buildString {
            append("[状态:").append(energyText).append("|触发:").append(spec.trigger).append("] 视觉靶子：")
            append(spec.title.take(56)).append('\n')
            append(spec.body.take(140)).append('\n')
            append("请给1个最小动作，结尾按【脱困落地】/【今日契约】/【伙伴沉淀】输出。")
        }.take(300)
    }

    fun buildOfflineFallbackSpec(
        trigger: String,
        targetPkg: String = "",
        cachedTitle: String = "",
        cachedBody: String = "",
        cachedTaskId: String = "",
        liveDurationSec: Long = 0L,
        liveClosingNote: String = "",
        nowMs: Long = System.currentTimeMillis(),
    ): UnifiedBriefSpec {
        val cleanTrigger = trigger.trim().ifBlank { "unlock" }
        val baseTitle = cachedTitle.trim().ifBlank { "今日唯一破冰一步（离线兜底）" }
        val baseBody = cachedBody.trim().ifBlank {
            "DSH 引擎离线/重启中，原生对话台秒开兜底：先花 2 分钟打开核心材料看第 1 题或写下 1 句断点，选下方按钮或直接回一句同步到原生 Outbox。"
        }
        return when (cleanTrigger) {
            "fun_intercept" -> UnifiedBriefSpec(
                id = "offline-fun-$nowMs",
                speaker = "strategist",
                title = "准备打开 ${targetPkg.ifBlank { "娱乐应用" }}？先做 1 秒决策",
                body = "当前还有主线推进「$baseTitle」。先做 3 分钟破冰即可换 15 分钟安心玩，或向大鱼申请 10 分钟定向通行证。",
                nextStepLabel = "先破冰 3 分钟换 15 分钟",
                nextStepTaskId = cachedTaskId,
                kind = "fun_negotiate",
                trigger = cleanTrigger,
                targetPkg = targetPkg,
                quickActions = listOf(
                    QuickActionSpec("qa-break-3m", "⚡ 先破冰 3 分钟换 15m", "start_2m", cachedTaskId),
                    QuickActionSpec("qa-pass-10m", "🎫 申请 10m 定向通行证", "request_pass_10m", targetPkg),
                    QuickActionSpec("qa-gemini", "🧠 我乱了·转 Gemini 脱困", "launch_gemini_text", baseTitle),
                ),
            )
            "post_live" -> UnifiedBriefSpec(
                id = "offline-postlive-$nowMs",
                speaker = "companion",
                title = "刚结束 ${liveDurationSec.coerceAtLeast(0L)} 秒 Live：立刻承接",
                body = liveClosingNote.trim().ifBlank { "趁刚才语锚思路还在，1 键开 15 分钟执行契约或记入 Obsidian。" },
                nextStepLabel = "立刻开 15m 执行契约",
                nextStepTaskId = cachedTaskId,
                kind = "post_live_handoff",
                trigger = cleanTrigger,
                quickActions = listOf(
                    QuickActionSpec("qa-c15", "▶ 立刻开 15m 执行契约", "start_contract_15m", liveClosingNote.ifBlank { baseTitle }),
                    QuickActionSpec("qa-obs", "📝 写入 Obsidian 沉淀", "save_obsidian", liveClosingNote.ifBlank { baseTitle }),
                    QuickActionSpec("qa-live", "🎙️ 再续 10m 语锚 Live", "launch_live", baseTitle),
                ),
            )
            else -> UnifiedBriefSpec(
                id = "offline-$cleanTrigger-$nowMs",
                speaker = "companion",
                title = baseTitle,
                body = baseBody,
                nextStepLabel = "立刻开干 2 分钟破冰",
                nextStepTaskId = cachedTaskId,
                kind = "micro_break",
                trigger = cleanTrigger,
                targetPkg = targetPkg,
                quickActions = listOf(
                    QuickActionSpec("qa-start-2m", "⚡ 立刻开干 2 分钟破冰", "start_2m", cachedTaskId),
                    QuickActionSpec("qa-live", "🎙️ 低电量·拉语锚破冰", "launch_live", baseTitle),
                    QuickActionSpec("qa-gemini", "🧠 卡住了·让 Gemini 拆细", "launch_gemini_text", baseTitle),
                ),
            )
        }
    }
}
