package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core

/**
 * Pure JVM-testable watchdog state machine solving the static-foreground lock bypass loophole
 * ("even when locked, staying inside an entertainment app without switching apps avoids re-evaluation").
 *
 * Monitors timed JIT Point-to-Point Leases / Earned Reward Passes and lock transitions:
 * - While a timed lease/pass is active (`until > now`), instructs the runtime to arm a lightweight tick.
 * - The instant `now >= until` OR a lockable state arrives while [currentPkg] is disallowed, emits
 *   [TickAction.EXPIRED_PULL_BACK] or [TickAction.PULL_BACK_NOW] without waiting for an app switch.
 */
class JitLeaseEnforcer {
    enum class TickAction {
        NONE,
        PULL_BACK_NOW,
        EXPIRED_PULL_BACK,
    }

    data class TickResult(
        val action: TickAction,
        val keepWatching: Boolean,
        val reason: String = "",
    )

    private var trackedUntilMs: Long = 0L
    private var trackedSource: String = ""
    private var lastTriggerAtMs: Long = 0L

    @Synchronized
    fun onDecisionUpdated(decision: ArbiterDecision?, now: Long) {
        if (decision == null) {
            if (trackedUntilMs <= now) {
                trackedUntilMs = 0L
                trackedSource = ""
            }
            return
        }
        if (decision.until > now) {
            trackedUntilMs = decision.until
            trackedSource = decision.source
        } else if (decision.source != trackedSource && !decision.forcePullBack) {
            trackedUntilMs = 0L
            trackedSource = decision.source
        }
    }

    @Synchronized
    fun evaluateTick(
        currentPkg: String?,
        now: Long,
        neverLock: Boolean,
        unifiedRelease: Boolean,
        decision: ArbiterDecision?,
        isBase: (String) -> Boolean = { false },
    ): TickResult {
        val pkg = currentPkg?.trim().orEmpty()
        val hasTimed = trackedUntilMs > 0L

        // Active countdown still running
        if (hasTimed && now < trackedUntilMs) {
            if (pkg.isEmpty() || neverLock || unifiedRelease || isBase(pkg)) {
                return TickResult(TickAction.NONE, keepWatching = true)
            }
            val verdict = decision?.decide(pkg, isBase)
            if (verdict?.lock == true && now - lastTriggerAtMs >= COOLDOWN_MS) {
                lastTriggerAtMs = now
                return TickResult(TickAction.PULL_BACK_NOW, keepWatching = true, reason = verdict.why)
            }
            return TickResult(TickAction.NONE, keepWatching = true)
        }

        // Timed lease/pass just expired!
        if (hasTimed && now >= trackedUntilMs) {
            val expiredSource = trackedSource
            trackedUntilMs = 0L
            trackedSource = ""
            if (pkg.isNotEmpty() && !neverLock && !unifiedRelease && !isBase(pkg)) {
                lastTriggerAtMs = now
                return TickResult(
                    TickAction.EXPIRED_PULL_BACK,
                    keepWatching = false,
                    reason = "租约/奖励到期强拉回砖 ($expiredSource)",
                )
            }
            return TickResult(TickAction.NONE, keepWatching = false)
        }

        // Static transition check (e.g., Brick baseline / strict mode turned on while sitting in entertainment app)
        if (decision != null && decision.forcePullBack && pkg.isNotEmpty() && !neverLock && !unifiedRelease) {
            val verdict = decision.decide(pkg, isBase)
            if (verdict.lock && now - lastTriggerAtMs >= COOLDOWN_MS) {
                lastTriggerAtMs = now
                return TickResult(TickAction.PULL_BACK_NOW, keepWatching = false, reason = verdict.why)
            }
        }
        return TickResult(TickAction.NONE, keepWatching = false)
    }

    @Synchronized
    fun isWatching(now: Long): Boolean = trackedUntilMs > now

    companion object {
        const val COOLDOWN_MS = 2_000L
    }
}
