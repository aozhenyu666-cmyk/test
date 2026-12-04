package io.github.ccch1mneyyy.dsh_app.fish.live.core

data class LiveSessionRecord(
    val id: String,
    val day: String,
    val startedAtWall: Long,
    val endedAtWall: Long,
    val effectiveSec: Int,
    val mutedPausedSec: Int = 0,
    val modeKind: String = "voice",
    val dropReason: String = "",
    val fedFragmentIds: List<String> = emptyList(),
    val fedPreview: String = "",
    val closingNote: String = "",
    val resolvedCount: Int = 0,
) {
    fun toMap(): Map<String, Any?> = linkedMapOf(
        "id" to id,
        "day" to day,
        "startedAtWall" to startedAtWall,
        "endedAtWall" to endedAtWall,
        "effectiveSec" to effectiveSec,
        "mutedPausedSec" to mutedPausedSec,
        "modeKind" to modeKind,
        "dropReason" to dropReason,
        "fedFragmentIds" to fedFragmentIds,
        "fedPreview" to fedPreview,
        "closingNote" to closingNote,
        "resolvedCount" to resolvedCount,
    )

    companion object {
        fun fromMap(m: Map<*, *>): LiveSessionRecord? {
            val id = (m["id"] as? String)?.trim().orEmpty()
            val day = (m["day"] as? String)?.trim().orEmpty()
            if (id.isEmpty() || day.isEmpty()) return null
            val fedIds = (m["fedFragmentIds"] as? List<*>)?.mapNotNull { it as? String } ?: emptyList()
            return LiveSessionRecord(
                id = id,
                day = day,
                startedAtWall = (m["startedAtWall"] as? Number)?.toLong() ?: 0L,
                endedAtWall = (m["endedAtWall"] as? Number)?.toLong() ?: 0L,
                effectiveSec = (m["effectiveSec"] as? Number)?.toInt() ?: 0,
                mutedPausedSec = (m["mutedPausedSec"] as? Number)?.toInt() ?: 0,
                modeKind = (m["modeKind"] as? String).orEmpty().ifBlank { "voice" },
                dropReason = (m["dropReason"] as? String).orEmpty(),
                fedFragmentIds = fedIds,
                fedPreview = (m["fedPreview"] as? String).orEmpty(),
                closingNote = (m["closingNote"] as? String).orEmpty(),
                resolvedCount = (m["resolvedCount"] as? Number)?.toInt() ?: 0,
            )
        }
    }
}

data class DailyLiveSummary(
    val day: String,
    val totalEffectiveSec: Int = 0,
    val totalMutedPausedSec: Int = 0,
    val longestStreakSec: Int = 0,
    val sessionCount: Int = 0,
    val dropCount: Int = 0,
    val earlyBailoutCount: Int = 0,
    val earnedTextSec: Int = 0,
    val spentTextSec: Int = 0,
    val pullCount: Int = 0,
) {
    val remainingTextSec: Int
        get() = (earnedTextSec - spentTextSec).coerceAtLeast(0)

    fun toMap(): Map<String, Any?> = linkedMapOf(
        "day" to day,
        "totalEffectiveSec" to totalEffectiveSec,
        "totalMutedPausedSec" to totalMutedPausedSec,
        "longestStreakSec" to longestStreakSec,
        "sessionCount" to sessionCount,
        "dropCount" to dropCount,
        "earlyBailoutCount" to earlyBailoutCount,
        "earnedTextSec" to earnedTextSec,
        "spentTextSec" to spentTextSec,
        "pullCount" to pullCount,
    )

    companion object {
        fun fromMap(m: Map<*, *>): DailyLiveSummary? {
            val day = (m["day"] as? String)?.trim().orEmpty()
            if (day.isEmpty()) return null
            return DailyLiveSummary(
                day = day,
                totalEffectiveSec = (m["totalEffectiveSec"] as? Number)?.toInt() ?: 0,
                totalMutedPausedSec = (m["totalMutedPausedSec"] as? Number)?.toInt() ?: 0,
                longestStreakSec = (m["longestStreakSec"] as? Number)?.toInt() ?: 0,
                sessionCount = (m["sessionCount"] as? Number)?.toInt() ?: 0,
                dropCount = (m["dropCount"] as? Number)?.toInt() ?: 0,
                earlyBailoutCount = (m["earlyBailoutCount"] as? Number)?.toInt() ?: 0,
                earnedTextSec = (m["earnedTextSec"] as? Number)?.toInt() ?: 0,
                spentTextSec = (m["spentTextSec"] as? Number)?.toInt() ?: 0,
                pullCount = (m["pullCount"] as? Number)?.toInt() ?: 0,
            )
        }
    }
}

data class ActiveSessionState(
    val sessionId: String = "",
    val day: String = "",
    val startedAtWall: Long = 0L,
    val lastActiveWall: Long = 0L,
    val effectiveSec: Int = 0,
    val mutedPausedSec: Int = 0,
    val remainderEarnedSec: Int = 0,
    val modeKind: String = "voice",
    val fedFragmentIds: List<String> = emptyList(),
    val fedPreview: String = "",
) {
    val active: Boolean get() = sessionId.isNotEmpty() && startedAtWall > 0L

    fun toMap(): Map<String, Any?> = linkedMapOf(
        "sessionId" to sessionId,
        "day" to day,
        "startedAtWall" to startedAtWall,
        "lastActiveWall" to lastActiveWall,
        "effectiveSec" to effectiveSec,
        "mutedPausedSec" to mutedPausedSec,
        "remainderEarnedSec" to remainderEarnedSec,
        "modeKind" to modeKind,
        "fedFragmentIds" to fedFragmentIds,
        "fedPreview" to fedPreview,
    )

    companion object {
        fun fromMap(m: Map<*, *>?): ActiveSessionState {
            if (m == null) return ActiveSessionState()
            return ActiveSessionState(
                sessionId = (m["sessionId"] as? String).orEmpty(),
                day = (m["day"] as? String).orEmpty(),
                startedAtWall = (m["startedAtWall"] as? Number)?.toLong() ?: 0L,
                lastActiveWall = (m["lastActiveWall"] as? Number)?.toLong() ?: 0L,
                effectiveSec = (m["effectiveSec"] as? Number)?.toInt() ?: 0,
                mutedPausedSec = (m["mutedPausedSec"] as? Number)?.toInt() ?: 0,
                remainderEarnedSec = (m["remainderEarnedSec"] as? Number)?.toInt() ?: 0,
                modeKind = (m["modeKind"] as? String).orEmpty().ifBlank { "voice" },
                fedFragmentIds = (m["fedFragmentIds"] as? List<*>)?.mapNotNull { it as? String } ?: emptyList(),
                fedPreview = (m["fedPreview"] as? String).orEmpty(),
            )
        }
    }
}

data class SessionLedger(
    val activeSession: ActiveSessionState = ActiveSessionState(),
    val dailySummaries: Map<String, DailyLiveSummary> = emptyMap(),
    val sessions: List<LiveSessionRecord> = emptyList(),
    val pendingFedFragmentIds: List<String> = emptyList(),
    val pendingFedPreview: String = "",
) {
    fun summaryFor(day: String): DailyLiveSummary = dailySummaries[day] ?: DailyLiveSummary(day = day)

    fun withPendingFeed(ids: List<String>, preview: String): SessionLedger =
        copy(pendingFedFragmentIds = ids, pendingFedPreview = preview.take(120))

    fun onTickOnline(
        day: String,
        nowWall: Long,
        addEffectiveSec: Int,
        addMutedPausedSec: Int,
        modeKind: String,
        textQuotaRatio: Int,
        textQuotaMaxSec: Int = 3600,
    ): SessionLedger {
        val prevActive = activeSession
        val started = prevActive.active && prevActive.day == day
        val cur = if (started) {
            prevActive
        } else {
            ActiveSessionState(
                sessionId = "sess_${nowWall}",
                day = day,
                startedAtWall = nowWall,
                lastActiveWall = nowWall,
                modeKind = modeKind,
                fedFragmentIds = pendingFedFragmentIds,
                fedPreview = pendingFedPreview,
            )
        }

        val nextEff = cur.effectiveSec + addEffectiveSec.coerceAtLeast(0)
        val nextMuted = cur.mutedPausedSec + addMutedPausedSec.coerceAtLeast(0)
        val ratio = textQuotaRatio.coerceIn(1, 10)
        val totalUnits = cur.remainderEarnedSec + addEffectiveSec.coerceAtLeast(0)
        val newEarned = totalUnits / ratio
        val nextRemainder = totalUnits % ratio

        val prevDay = summaryFor(day)
        val nextDay = prevDay.copy(
            totalEffectiveSec = prevDay.totalEffectiveSec + addEffectiveSec.coerceAtLeast(0),
            totalMutedPausedSec = prevDay.totalMutedPausedSec + addMutedPausedSec.coerceAtLeast(0),
            longestStreakSec = maxOf(prevDay.longestStreakSec, nextEff),
            earnedTextSec = (prevDay.earnedTextSec + newEarned).coerceAtMost(textQuotaMaxSec),
        )
        val nextSummaries = dailySummaries.toMutableMap().apply { put(day, nextDay) }

        return copy(
            activeSession = cur.copy(
                lastActiveWall = nowWall,
                effectiveSec = nextEff,
                mutedPausedSec = nextMuted,
                remainderEarnedSec = nextRemainder,
                modeKind = if (modeKind != "none") modeKind else cur.modeKind,
            ),
            dailySummaries = nextSummaries,
        )
    }

    fun consumeTextQuota(day: String, spendSec: Int): SessionLedger {
        val spend = spendSec.coerceAtLeast(0)
        if (spend == 0) return this
        val prev = summaryFor(day)
        val actualSpend = spend.coerceAtMost(prev.remainingTextSec)
        val nextDay = prev.copy(spentTextSec = prev.spentTextSec + actualSpend)
        val nextSummaries = dailySummaries.toMutableMap().apply { put(day, nextDay) }
        return copy(dailySummaries = nextSummaries)
    }

    fun recordPullOrLock(day: String): SessionLedger {
        val prev = summaryFor(day)
        val nextDay = prev.copy(pullCount = prev.pullCount + 1)
        val nextSummaries = dailySummaries.toMutableMap().apply { put(day, nextDay) }
        return copy(dailySummaries = nextSummaries)
    }

    fun endSessionIfNeeded(
        nowWall: Long,
        dropReason: String = "ended",
        earlyBailoutThresholdSec: Int = 45,
        maxHistoryCount: Int = 300,
        minValidSessionSec: Int = 0,
    ): Pair<SessionLedger, LiveSessionRecord?> {
        val cur = activeSession
        if (!cur.active) return this to null
        val day = cur.day
        val prevDay = summaryFor(day)
        if (minValidSessionSec > 0 && cur.effectiveSec < minValidSessionSec) {
            val rolledBackEffective = (prevDay.totalEffectiveSec - cur.effectiveSec).coerceAtLeast(0)
            val rolledBackMuted = (prevDay.totalMutedPausedSec - cur.mutedPausedSec).coerceAtLeast(0)
            val dayMaxHistory = sessions.asSequence().filter { it.day == day }.maxOfOrNull { it.effectiveSec } ?: 0
            val nextDay = prevDay.copy(
                totalEffectiveSec = rolledBackEffective,
                totalMutedPausedSec = rolledBackMuted,
                longestStreakSec = dayMaxHistory,
            )
            val nextSummaries = dailySummaries.toMutableMap().apply { put(day, nextDay) }
            return copy(
                activeSession = ActiveSessionState(),
                dailySummaries = nextSummaries,
            ) to null
        }
        val isEarly = cur.effectiveSec in 1 until earlyBailoutThresholdSec
        val endedRecord = if (cur.effectiveSec > 0 || cur.mutedPausedSec > 0) {
            LiveSessionRecord(
                id = cur.sessionId,
                day = day,
                startedAtWall = cur.startedAtWall,
                endedAtWall = nowWall.coerceAtLeast(cur.startedAtWall),
                effectiveSec = cur.effectiveSec,
                mutedPausedSec = cur.mutedPausedSec,
                modeKind = cur.modeKind,
                dropReason = dropReason,
                fedFragmentIds = cur.fedFragmentIds,
                fedPreview = cur.fedPreview,
            )
        } else null

        val nextDay = prevDay.copy(
            sessionCount = prevDay.sessionCount + if (endedRecord != null) 1 else 0,
            dropCount = prevDay.dropCount + 1,
            earlyBailoutCount = prevDay.earlyBailoutCount + if (isEarly) 1 else 0,
        )
        val nextSummaries = dailySummaries.toMutableMap().apply { put(day, nextDay) }
        val nextSessions = if (endedRecord != null) (sessions + endedRecord).takeLast(maxHistoryCount) else sessions
        return copy(
            activeSession = ActiveSessionState(),
            dailySummaries = nextSummaries,
            sessions = nextSessions,
        ) to endedRecord
    }

    fun attachClosingNote(sessionId: String, note: String, resolvedCount: Int = 0): SessionLedger {
        val clean = note.trim().take(400)
        val updated = sessions.map { rec ->
            if (rec.id == sessionId) {
                rec.copy(
                    closingNote = if (clean.isNotEmpty()) clean else rec.closingNote,
                    resolvedCount = rec.resolvedCount + resolvedCount.coerceAtLeast(0),
                )
            } else {
                rec
            }
        }
        return copy(sessions = updated)
    }

    fun toJson(): String = LiveJson.encode(
        linkedMapOf(
            "activeSession" to activeSession.toMap(),
            "dailySummaries" to dailySummaries.mapValues { it.value.toMap() },
            "sessions" to sessions.map { it.toMap() },
            "pendingFedFragmentIds" to pendingFedFragmentIds,
            "pendingFedPreview" to pendingFedPreview,
        ),
    )

    companion object {
        fun fromJson(json: String): SessionLedger {
            if (json.isBlank()) return SessionLedger()
            val m = runCatching { LiveJson.parse(json) as? Map<*, *> }.getOrNull() ?: return SessionLedger()
            val active = ActiveSessionState.fromMap(m["activeSession"] as? Map<*, *>)
            val summaries = LinkedHashMap<String, DailyLiveSummary>()
            (m["dailySummaries"] as? Map<*, *>)?.forEach { (k, v) ->
                if (k is String && v is Map<*, *>) {
                    DailyLiveSummary.fromMap(v)?.let { summaries[k] = it }
                }
            }
            val sessionList = (m["sessions"] as? List<*>)?.mapNotNull { raw ->
                (raw as? Map<*, *>)?.let(LiveSessionRecord::fromMap)
            } ?: emptyList()
            val pendingIds = (m["pendingFedFragmentIds"] as? List<*>)?.mapNotNull { it as? String } ?: emptyList()
            val pendingPreview = (m["pendingFedPreview"] as? String).orEmpty()
            return SessionLedger(
                activeSession = active,
                dailySummaries = summaries,
                sessions = sessionList,
                pendingFedFragmentIds = pendingIds,
                pendingFedPreview = pendingPreview,
            )
        }

        fun formatDuration(sec: Int): String {
            val s = sec.coerceAtLeast(0)
            val h = s / 3600
            val m = (s % 3600) / 60
            val rem = s % 60
            return when {
                h > 0 -> "${h}h ${m}m"
                m > 0 -> "${m}m ${rem}s"
                else -> "${rem}s"
            }
        }

        fun exportMarkdown(
            day: String,
            summary: DailyLiveSummary,
            sessionsForDay: List<LiveSessionRecord>,
            timeFormatter: (Long) -> String,
        ): String {
            val sb = StringBuilder()
            sb.appendLine("---")
            sb.appendLine("title: \"$day · Gemini Live 保持记录\"")
            sb.appendLine("category: live_ledger")
            sb.appendLine("status: raw")
            sb.appendLine("created: $day")
            sb.appendLine("tags:")
            sb.appendLine("  - FishLive")
            sb.appendLine("  - GeminiLive")
            sb.appendLine("  - 保持记录")
            sb.appendLine("---")
            sb.appendLine()
            sb.appendLine("# $day · Gemini Live 保持时间记录")
            sb.appendLine()
            sb.appendLine("- **今日有效保持**：${formatDuration(summary.totalEffectiveSec)}（${summary.totalEffectiveSec}s）")
            sb.appendLine("- **最长连续单次**：${formatDuration(summary.longestStreakSec)}")
            sb.appendLine("- **会话/掉线/秒退**：${summary.sessionCount} 次 / ${summary.dropCount} 次 / ${summary.earlyBailoutCount} 次")
            sb.appendLine("- **静音暂停过滤**：${formatDuration(summary.totalMutedPausedSec)}")
            sb.appendLine("- **3:1 文字余额**：已挣 ${formatDuration(summary.earnedTextSec)} / 已用 ${formatDuration(summary.spentTextSec)} / 剩余 ${formatDuration(summary.remainingTextSec)}")
            sb.appendLine()
            sb.appendLine("## 会话明细")
            if (sessionsForDay.isEmpty()) {
                sb.appendLine("- 暂无已完成会话记录。")
            } else {
                for (rec in sessionsForDay) {
                    val startStr = timeFormatter(rec.startedAtWall)
                    val endStr = timeFormatter(rec.endedAtWall)
                    sb.append("- **$startStr–$endStr** · `${formatDuration(rec.effectiveSec)}` · `${rec.modeKind}`")
                    if (rec.dropReason.isNotBlank()) sb.append(" · (${rec.dropReason})")
                    sb.appendLine()
                    if (rec.fedPreview.isNotBlank()) sb.appendLine("  - 投喂靶子：${rec.fedPreview}")
                    if (rec.closingNote.isNotBlank()) sb.appendLine("  - 收口结论：${rec.closingNote}")
                }
            }
            return sb.toString()
        }
    }
}
