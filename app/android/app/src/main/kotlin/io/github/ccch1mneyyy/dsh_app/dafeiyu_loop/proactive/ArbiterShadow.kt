package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.proactive

import android.content.Context
import android.util.Log
import io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core.AppAliasMapper
import io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core.ArbiterDecision
import io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core.ArbiterPersistencePolicy
import io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core.BeijingClock
import io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core.PersistedArbiterSnapshot
import io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core.StrictAcceptanceLockState
import io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core.TargetedPassPlan
import io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.intercept.InterceptRuntime
import io.github.ccch1mneyyy.dsh_app.phone.a11y.SessionFactsOf
import java.io.File
import java.time.LocalDate

/**
 * Pure JVM-testable enforcement evaluator when `arbiterEnforce` is enabled.
 * Guarantees I1 ([neverLock] / [isSystem] always open), I4 ([disarmed] always open),
 * test-mode shadow precedence, and I2 (non-empty [why] & [unlockHow] whenever [shouldLock] is true).
 */
data class ArbiterEnforceOutcome(
    val shouldLock: Boolean,
    val why: String,
    val unlockHow: String,
    val needPass: Boolean = false,
    val priority: String = "",
    val reasonTag: String = "",
)

object ArbiterEnforcePolicy {
    const val DEFAULT_ENFORCE_ENABLED = true

    fun resolveEnforceSwitch(persistedValue: Boolean?): Boolean = persistedValue ?: DEFAULT_ENFORCE_ENABLED

    fun evaluateAt(
        arbiterEnforce: Boolean,
        decision: ArbiterDecision?,
        receivedAt: Long,
        now: Long,
        pkg: String?,
        neverLock: Boolean,
        disarmed: Boolean,
        shadow: Boolean,
        isSystem: Boolean = false,
        released: Boolean = false,
    ): ArbiterEnforceOutcome? = evaluate(
        arbiterEnforce = arbiterEnforce,
        decision = decision,
        pkg = pkg,
        neverLock = neverLock,
        disarmed = disarmed,
        shadow = shadow,
        isSystem = isSystem,
        released = released,
        decisionFresh = decision != null && ArbiterDecision.isFresh(receivedAt, now),
    )

    fun evaluate(
        arbiterEnforce: Boolean,
        decision: ArbiterDecision?,
        pkg: String?,
        neverLock: Boolean,
        disarmed: Boolean,
        shadow: Boolean,
        isSystem: Boolean = false,
        released: Boolean = false,
        decisionFresh: Boolean = true,
    ): ArbiterEnforceOutcome? {
        if (!arbiterEnforce || decision == null || !decisionFresh) return null
        val p = pkg?.trim().orEmpty()
        if (p.isEmpty() || neverLock || isSystem) {
            return ArbiterEnforceOutcome(shouldLock = false, why = "base", unlockHow = "", reasonTag = "never_lock")
        }
        if (disarmed) {
            return ArbiterEnforceOutcome(shouldLock = false, why = "disarmed", unlockHow = "", reasonTag = "disarmed")
        }
        if (released) {
            return ArbiterEnforceOutcome(shouldLock = false, why = "released", unlockHow = "", reasonTag = "released")
        }
        val verdict = decision.decide(p) { false }
        if (!verdict.lock) {
            return ArbiterEnforceOutcome(
                shouldLock = false,
                why = verdict.why,
                unlockHow = decision.unlockHow,
                needPass = false,
                priority = decision.priority,
                reasonTag = "arbiter_open",
            )
        }
        if (shadow) {
            return ArbiterEnforceOutcome(
                shouldLock = false,
                why = verdict.why.ifBlank { decision.why },
                unlockHow = decision.unlockHow,
                needPass = verdict.needPass,
                priority = decision.priority,
                reasonTag = "shadow",
            )
        }
        val effectiveWhy = verdict.why.ifBlank { decision.why }.ifBlank { "当前处于专注保护" }
        val effectiveUnlock = decision.unlockHow.ifBlank {
            if (verdict.needPass) "先跟鲸澜申请通行证" else "完成当前局或刷题解锁"
        }
        return ArbiterEnforceOutcome(
            shouldLock = true,
            why = effectiveWhy,
            unlockHow = effectiveUnlock,
            needPass = verdict.needPass,
            priority = decision.priority,
            reasonTag = "arbiter_lock",
        )
    }
}

/**
 * 2026-11-18 裁决器影子对比与 H5 执法开关（默认开）：
 * - `arbiterEnforce == false`：只计算并记分歧到 files/loop/arbiter-diff.jsonl，不执法；
 * - `arbiterEnforce == true`：由 [evaluateForEnforce] 给出唯一裁决，同时永不锁/测试模式/紧急解除仍优先于一切。
 */
object ArbiterShadow {
    private const val TAG = "DshArbiterShadow"
    private const val DEDUPE_MS = 10 * 60_000L
    private const val PREFS = "dsh_arbiter_enforce"
    private const val KEY_ENFORCE = "arbiter_enforce"
    private const val KEY_PASS_PKG = "targeted_pass_pkg"
    private const val KEY_PASS_LABEL = "targeted_pass_label"
    private const val KEY_PASS_UNTIL = "targeted_pass_until"
    private const val KEY_PASS_DAY = "targeted_pass_day"
    private const val KEY_PASS_USED = "targeted_pass_used"
    @Volatile private var current: ArbiterDecision? = null
    @Volatile private var receivedAt: Long = 0L
    @Volatile private var strictLock: StrictAcceptanceLockState = StrictAcceptanceLockState()
    @Volatile private var restored: Boolean = false
    @Volatile private var appCtx: Context? = null
    @Volatile private var enforceCache: Boolean? = null
    private val persistLock = Any()
    private val lastLogged = HashMap<String, Long>()

    private fun storeFile(ctx: Context): File = File(File(ctx.applicationContext.filesDir, "loop"), "arbiter_decision.json")

    fun ensureRestored(ctx: Context) {
        val c = ctx.applicationContext
        if (appCtx == null) appCtx = c
        if (restored) return
        synchronized(persistLock) {
            if (restored) return
            restored = true
            runCatching {
                val f = storeFile(c)
                if (f.isFile) {
                    val snap = ArbiterPersistencePolicy.decode(f.readText(Charsets.UTF_8))
                    if (current == null && snap.decision != null) {
                        current = snap.decision
                        receivedAt = snap.receivedAt
                    }
                    if (!strictLock.active && snap.strictLock.active) {
                        strictLock = snap.strictLock
                    }
                }
            }.onFailure { Log.w(TAG, "restore arbiter snapshot failed", it) }
        }
    }

    private fun persistNow(ctx: Context? = appCtx) {
        val c = ctx?.applicationContext ?: return
        synchronized(persistLock) {
            runCatching {
                val f = storeFile(c)
                f.parentFile?.mkdirs()
                val text = ArbiterPersistencePolicy.encode(
                    PersistedArbiterSnapshot(
                        decision = current,
                        receivedAt = receivedAt,
                        strictLock = strictLock,
                    ),
                )
                val tmp = File(f.parentFile, "${f.name}.tmp")
                tmp.writeText(text, Charsets.UTF_8)
                if (!tmp.renameTo(f)) f.writeText(text, Charsets.UTF_8)
            }.onFailure { Log.w(TAG, "persist arbiter snapshot failed", it) }
        }
    }

    fun enforceEnabled(ctx: Context): Boolean {
        enforceCache?.let { return it }
        return runCatching {
            val prefs = ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val persisted = if (prefs.contains(KEY_ENFORCE)) prefs.getBoolean(KEY_ENFORCE, true) else null
            ArbiterEnforcePolicy.resolveEnforceSwitch(persisted)
        }.getOrDefault(ArbiterEnforcePolicy.DEFAULT_ENFORCE_ENABLED).also { enforceCache = it }
    }

    fun setEnforceEnabled(ctx: Context, on: Boolean) {
        if (enforceCache == on) return
        enforceCache = on
        runCatching {
            ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().putBoolean(KEY_ENFORCE, on).apply()
        }
        Log.i(TAG, "arbiterEnforce=$on")
    }

    fun evaluateForEnforce(ctx: Context, pkg: String?): ArbiterEnforceOutcome? {
        ensureRestored(ctx)
        if (!enforceEnabled(ctx)) return null
        val p = pkg?.trim().orEmpty()
        val now = System.currentTimeMillis()
        val activePass = activeTargetedPass(ctx, now)
        if (p.isNotEmpty() && activePass?.first == p) {
            return ArbiterEnforceOutcome(
                shouldLock = false,
                why = "鲸澜定向限时通行证生效中（${activePass.second}）",
                unlockHow = "到期原生自动回锁",
                reasonTag = "targeted_pass",
            )
        }
        val released = runCatching { ProactiveRuntime.hasUnifiedRelease(now) }.getOrDefault(false) ||
            runCatching { InterceptRuntime.isBoutBufferActive() }.getOrDefault(false)
        val (effective, fresh) = ArbiterPersistencePolicy.resolveEffectiveDecision(
            PersistedArbiterSnapshot(current, receivedAt, strictLock),
            now,
        )
        return ArbiterEnforcePolicy.evaluate(
            arbiterEnforce = true,
            decision = effective,
            pkg = p,
            neverLock = p.isNotEmpty() && LockSafety.neverLock(ctx, p),
            disarmed = LockSafety.isDisarmedForPackage(ctx, p, now),
            shadow = LockSafety.shadow(ctx),
            isSystem = p.isNotEmpty() && SessionFactsOf.isSystem(ctx, p),
            released = released,
            decisionFresh = fresh,
        )
    }

    fun activeTargetedPass(ctx: Context, now: Long = System.currentTimeMillis()): Triple<String, String, Long>? {
        val prefs = ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val until = prefs.getLong(KEY_PASS_UNTIL, 0L)
        val pkg = prefs.getString(KEY_PASS_PKG, "").orEmpty().trim()
        if (pkg.isEmpty() || until <= now) return null
        val label = prefs.getString(KEY_PASS_LABEL, pkg).orEmpty().ifBlank { pkg }
        return Triple(pkg, label, until)
    }

    fun grantTargetedPass(ctx: Context, appInput: String, minutes: Int, reason: String): Pair<TargetedPassPlan, Long> {
        val appCtx = ctx.applicationContext
        val pm = appCtx.packageManager
        val installedLabels = runCatching {
            pm.getInstalledApplications(0).associate { info ->
                info.packageName to pm.getApplicationLabel(info).toString()
            }
        }.getOrDefault(emptyMap())
        val prefs = appCtx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val today = LocalDate.now(java.time.ZoneId.of(BeijingClock.ZONE.id)).toString()
        val storedDay = prefs.getString(KEY_PASS_DAY, "").orEmpty()
        val usedToday = if (storedDay == today) prefs.getInt(KEY_PASS_USED, 0) else 0
        val planned = AppAliasMapper.planTargetedPass(
            appInput = appInput,
            minutesRequested = minutes,
            rawReason = reason,
            dailyUsed = usedToday,
            dailyCap = 3,
            installedLabels = installedLabels,
        )
        if (!planned.ok) return planned to 0L
        val until = System.currentTimeMillis() + planned.minutes * 60_000L
        prefs.edit()
            .putString(KEY_PASS_PKG, planned.packageName)
            .putString(KEY_PASS_LABEL, planned.appLabel)
            .putLong(KEY_PASS_UNTIL, until)
            .putString(KEY_PASS_DAY, today)
            .putInt(KEY_PASS_USED, usedToday + 1)
            .apply()
        Log.i(TAG, "targetedPass granted: pkg=${planned.packageName} label=${planned.appLabel} min=${planned.minutes}")
        return planned to until
    }

    fun isNeedPass(ctx: Context, pkg: String?): Boolean {
        ensureRestored(ctx)
        if (!enforceEnabled(ctx)) return false
        val p = pkg?.trim().orEmpty()
        if (p.isEmpty()) return false
        val d = currentFresh() ?: return false
        return p in d.needPass
    }

    fun update(raw: Any?, ctx: Context? = null) {
        if (ctx != null) ensureRestored(ctx)
        val parsed = ArbiterDecision.fromWire(raw)
        if (parsed != null) {
            current = parsed
            receivedAt = System.currentTimeMillis()
        } else if (raw == null) {
            current = null
            receivedAt = 0L
        }
        persistNow(ctx)
    }

    fun setStrictAcceptanceLock(
        ctx: Context,
        taskTitle: String,
        allowPackages: Set<String> = emptySet(),
        until: Long = 0L,
    ) {
        ensureRestored(ctx)
        val now = System.currentTimeMillis()
        strictLock = StrictAcceptanceLockState(
            active = true,
            taskTitle = taskTitle.trim().take(160),
            lockedAt = now,
            until = until,
            allowPackages = allowPackages.map { it.trim() }.filter { it.isNotEmpty() }.toSet(),
        )
        persistNow(ctx)
        Log.i(TAG, "strictAcceptanceLock armed: title=$taskTitle allow=${strictLock.allowPackages}")
    }

    fun clearStrictAcceptanceLock(ctx: Context? = appCtx) {
        if (ctx != null) ensureRestored(ctx)
        if (!strictLock.active) return
        strictLock = StrictAcceptanceLockState()
        persistNow(ctx)
        Log.i(TAG, "strictAcceptanceLock cleared")
    }

    fun strictAcceptanceState(ctx: Context): StrictAcceptanceLockState {
        ensureRestored(ctx)
        return strictLock
    }

    /** 吊销「Live 在线免锁」瞬态缓存，防止切出后沿用旧免锁态滑进娱乐 App。 */
    fun invalidateIfLiveKeepAliveUnlock() {
        val cur = current ?: return
        if (cur.source == "GEMINI_LIVE_KEEPALIVE_UNLOCK" ||
            (cur.mode == ArbiterDecision.MODE_FREE && cur.priority == "P2")
        ) {
            current = null
            receivedAt = 0L
        }
    }

    /** 常驻 Live 掉线超缓冲时在端侧立即武装 P2 GEMINI_LIVE_CELL 白名单，不等 60s 周期 /plan。 */
    fun armLocalLiveDropLock(allowPackages: Set<String>, why: String, unlockHow: String) {
        val cur = current
        if (cur != null && cur.priority in setOf("P0", "P1", "P1.1", "P3")) return
        current = ArbiterDecision(
            mode = ArbiterDecision.MODE_ALLOWLIST,
            allow = allowPackages,
            why = why,
            unlockHow = unlockHow,
            priority = "P2",
            source = "GEMINI_LIVE_CELL",
        )
        receivedAt = System.currentTimeMillis()
    }

    fun isHardBlackout(d: ArbiterDecision?): Boolean =
        d != null && (d.priority == "P1.1" || d.source == "HARD_BLACKOUT")

    /** 重连 Live 达标时毫秒级清除端侧武装的 P2 断线锁。 */
    fun clearLocalLiveDropLock() {
        if (current?.source == "GEMINI_LIVE_CELL") {
            current = null
            receivedAt = 0L
        }
    }

    fun current(): ArbiterDecision? = current

    fun currentFresh(now: Long = System.currentTimeMillis()): ArbiterDecision? =
        ArbiterPersistencePolicy.resolveEffectiveDecision(
            PersistedArbiterSnapshot(current, receivedAt, strictLock),
            now,
        ).first

    /** 底座：永不锁那一层，加上系统自带的 App（宁可放过）。 */
    fun isBase(ctx: Context, pkg: String): Boolean =
        LockSafety.neverLock(ctx, pkg) || SessionFactsOf.isSystem(ctx, pkg)

    fun observe(ctx: Context, pkg: String?) {
        val d = current ?: return
        val p = pkg?.trim().orEmpty()
        if (p.isEmpty()) return
        val verdict = d.decide(p) { isBase(ctx, it) }
        val old = runCatching {
            ProactiveRuntime.wouldLock(p) ||
                (InterceptRuntime.enabled() && InterceptRuntime.config().targetFor(p) != null)
        }.getOrDefault(false)
        if (verdict.lock == old) return
        val now = System.currentTimeMillis()
        val key = p + ":" + verdict.lock
        synchronized(lastLogged) {
            val last = lastLogged[key] ?: 0L
            if (now - last < DEDUPE_MS) return
            lastLogged[key] = now
        }
        runCatching {
            val f = File(File(ctx.filesDir, "loop"), "arbiter-diff.jsonl")
            f.parentFile?.mkdirs()
            if (f.length() > 512 * 1024) f.writeText("")
            val line = org.json.JSONObject()
                .put("at", now).put("pkg", p).put("mode", d.mode).put("priority", d.priority)
                .put("newLock", verdict.lock).put("oldLock", old).put("why", verdict.why).put("needPass", verdict.needPass)
            f.appendText(line.toString() + "\n")
        }.onFailure { Log.w(TAG, "diff log", it) }
        Log.i(TAG, "diff $p new=${verdict.lock} old=$old mode=${d.mode} (${verdict.why})")
    }
}
