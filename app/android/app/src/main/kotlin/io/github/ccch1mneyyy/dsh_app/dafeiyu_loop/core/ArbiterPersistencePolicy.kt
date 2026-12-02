package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core

import org.json.JSONArray
import org.json.JSONObject

/**
 * Pure JVM-testable Fail-Closed persistence & offline strict acceptance lock policy for [ArbiterShadow].
 *
 * Ensures:
 * 1) Node engine crashes or full Android process restarts preserve the latest arbiter decision and
 *    strict acceptance lock on disk so crashes NEVER yield bypass / escape windows.
 * 2) When persisted strict acceptance is active OR an explicit [until] lock deadline is still in
 *    the future ([now] < [until]), enforcement continues Fail-Closed even past the 10-minute
 *    normal freshness TTL until unlocked cleanly or expired.
 */
data class StrictAcceptanceLockState(
    val active: Boolean = false,
    val taskTitle: String = "",
    val lockedAt: Long = 0L,
    val until: Long = 0L,
    val allowPackages: Set<String> = emptySet(),
) {
    fun isEnforcedAt(now: Long): Boolean {
        if (!active) return false
        return until <= 0L || now < until
    }

    fun toJson(): JSONObject = JSONObject()
        .put("active", active)
        .put("taskTitle", taskTitle)
        .put("lockedAt", lockedAt)
        .put("until", until)
        .put("allowPackages", JSONArray(allowPackages.sorted()))

    companion object {
        fun fromJson(obj: JSONObject?): StrictAcceptanceLockState {
            if (obj == null) return StrictAcceptanceLockState()
            val pkgs = linkedSetOf<String>()
            val arr = obj.optJSONArray("allowPackages")
            if (arr != null) {
                for (i in 0 until arr.length()) {
                    val s = arr.optString(i).trim()
                    if (s.isNotEmpty()) pkgs.add(s)
                }
            }
            return StrictAcceptanceLockState(
                active = obj.optBoolean("active", false),
                taskTitle = obj.optString("taskTitle", ""),
                lockedAt = obj.optLong("lockedAt", 0L),
                until = obj.optLong("until", 0L),
                allowPackages = pkgs,
            )
        }
    }
}

data class PersistedArbiterSnapshot(
    val decision: ArbiterDecision? = null,
    val receivedAt: Long = 0L,
    val strictLock: StrictAcceptanceLockState = StrictAcceptanceLockState(),
)

object ArbiterPersistencePolicy {
    fun encode(snapshot: PersistedArbiterSnapshot): String {
        val root = JSONObject()
            .put("v", 1)
            .put("receivedAt", snapshot.receivedAt)
            .put("strictLock", snapshot.strictLock.toJson())
        snapshot.decision?.let { d ->
            val denyArr = JSONArray()
            for ((pkg, why) in d.deny) {
                denyArr.put(JSONObject().put("app", pkg).put("why", why))
            }
            root.put(
                "decision",
                JSONObject()
                    .put("mode", d.mode)
                    .put("allow", JSONArray(d.allow.sorted()))
                    .put("deny", denyArr)
                    .put("needPass", JSONArray(d.needPass.sorted()))
                    .put("why", d.why)
                    .put("unlockHow", d.unlockHow)
                    .put("priority", d.priority)
                    .put("source", d.source)
                    .put("until", d.until)
                    .put("forcePullBack", d.forcePullBack),
            )
        }
        return root.toString()
    }

    fun decode(raw: String?): PersistedArbiterSnapshot {
        if (raw.isNullOrBlank()) return PersistedArbiterSnapshot()
        return runCatching {
            val root = JSONObject(raw)
            val receivedAt = root.optLong("receivedAt", 0L)
            val strictLock = StrictAcceptanceLockState.fromJson(root.optJSONObject("strictLock"))
            val decObj = root.optJSONObject("decision")
            val decision = if (decObj == null) {
                null
            } else {
                val map = LinkedHashMap<String, Any?>()
                map["mode"] = decObj.optString("mode")
                map["allow"] = jsonStringList(decObj.optJSONArray("allow"))
                map["needPass"] = jsonStringList(decObj.optJSONArray("needPass"))
                val denyList = mutableListOf<Map<String, Any?>>()
                val denyArr = decObj.optJSONArray("deny")
                if (denyArr != null) {
                    for (i in 0 until denyArr.length()) {
                        val item = denyArr.optJSONObject(i) ?: continue
                        denyList.add(mapOf("app" to item.optString("app"), "why" to item.optString("why")))
                    }
                }
                map["deny"] = denyList
                map["why"] = decObj.optString("why")
                map["unlockHow"] = decObj.optString("unlockHow")
                map["priority"] = decObj.optString("priority")
                map["source"] = decObj.optString("source")
                map["until"] = decObj.optLong("until", 0L)
                map["forcePullBack"] = decObj.optBoolean("forcePullBack", false)
                ArbiterDecision.fromWire(map)
            }
            PersistedArbiterSnapshot(
                decision = decision,
                receivedAt = receivedAt,
                strictLock = strictLock,
            )
        }.getOrDefault(PersistedArbiterSnapshot())
    }

    /**
     * Resolves the effective decision when online OR during a Node crash/restart gap (Fail-Closed):
     * - If [strictLock] is active, overlay a strict allowlist (restricting or overriding non-strict decisions).
     * - If [decision] is within [ArbiterDecision.FRESH_MS] OR has an explicit unexpired deadline ([until] > [now]),
     *   treat it as authoritative & enforceable even across >10m engine outage.
     */
    fun resolveEffectiveDecision(
        snapshot: PersistedArbiterSnapshot,
        now: Long,
    ): Pair<ArbiterDecision?, Boolean> {
        val base = snapshot.decision
        val strict = snapshot.strictLock
        if (strict.isEnforcedAt(now)) {
            val mergedAllow = if (base != null && base.mode == ArbiterDecision.MODE_ALLOWLIST && isFailClosedFresh(base, snapshot.receivedAt, now)) {
                (strict.allowPackages + base.allow).toSet()
            } else {
                strict.allowPackages
            }
            val strictDecision = ArbiterDecision(
                mode = ArbiterDecision.MODE_ALLOWLIST,
                allow = mergedAllow,
                why = "严格验收锁生效中：${strict.taskTitle.ifBlank { "先完成交付与验收" }}",
                unlockHow = "提交截图由 Gemini 追问解锁，或输入离线 HMAC 校验码",
                priority = "P1",
                source = "STRICT_ACCEPTANCE_LOCK",
                until = strict.until,
                forcePullBack = true,
            )
            return strictDecision to true
        }
        if (base == null) return null to false
        return if (isFailClosedFresh(base, snapshot.receivedAt, now)) {
            base to true
        } else {
            null to false
        }
    }

    fun isFailClosedFresh(decision: ArbiterDecision, receivedAt: Long, now: Long): Boolean {
        if (ArbiterDecision.isFresh(receivedAt, now)) return true
        // Persisted non-open decision with explicit future deadline remains Fail-Closed across engine outages.
        if (decision.mode != ArbiterDecision.MODE_OPEN && decision.until > now) return true
        return false
    }

    private fun jsonStringList(arr: JSONArray?): List<String> {
        if (arr == null) return emptyList()
        val list = mutableListOf<String>()
        for (i in 0 until arr.length()) {
            val s = arr.optString(i).trim()
            if (s.isNotEmpty()) list.add(s)
        }
        return list
    }
}
