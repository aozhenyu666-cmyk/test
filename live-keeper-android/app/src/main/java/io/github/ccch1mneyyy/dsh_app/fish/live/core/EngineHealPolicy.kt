package io.github.ccch1mneyyy.dsh_app.fish.live.core

data class DafeiyuEngineStatus(
    val installed: Boolean = false,
    val targetPkg: String = "",
    val reachable: Boolean = false,
    val enginePhase: String = "unknown",
    val serviceRunning: Boolean = false,
    val engineWanted: Boolean = true,
    val a11yConnected: Boolean = false,
    val checkedAtWall: Long = 0L,
) {
    fun label(): String = when {
        !installed -> "未安装大肥鱼"
        !reachable -> "大肥鱼进程休眠/失联"
        enginePhase == "running" -> "引擎运行中 (RUNNING)"
        enginePhase == "starting" -> "引擎冷启动中 (STARTING)"
        !engineWanted -> "已手动停止"
        else -> "引擎掉线 (${enginePhase.ifBlank { "stopped" }})"
    }
}

data class EngineHealInput(
    val nowWall: Long,
    val minuteOfDay: Int,
    val config: LiveConfig,
    val keeperState: KeeperState,
    val screenOn: Boolean,
    val engineStatus: DafeiyuEngineStatus,
    val recentHealWalls: List<Long>,
)

data class EngineHealDecision(
    val shouldHeal: Boolean,
    val reason: String,
)

/**
 * 纯 JVM 可测：决定「语锚Live」何时主动打开大肥鱼并稳住 10 秒拉起引擎。
 */
object EngineHealPolicy {
    private const val HOUR_MS = 60 * 60_000L

    fun decide(input: EngineHealInput): EngineHealDecision {
        val cfg = input.config.normalized()
        val st = input.engineStatus
        if (!st.installed) return EngineHealDecision(false, "dafeiyu_not_installed")
        if (!cfg.fishEngineAutoHeal) return EngineHealDecision(false, "auto_heal_disabled")
        if (st.reachable && !st.engineWanted) return EngineHealDecision(false, "user_stopped_engine")
        if (st.reachable && (st.enginePhase == "running" || st.enginePhase == "starting" || st.enginePhase == "installing")) {
            return EngineHealDecision(false, "engine_healthy_${st.enginePhase}")
        }
        if (input.keeperState == KeeperState.LIVE_ONLINE || input.keeperState == KeeperState.CONNECTING) {
            return EngineHealDecision(false, "live_session_protected")
        }
        if (!input.screenOn) return EngineHealDecision(false, "screen_off")
        if (ScheduleAndGatePolicy.isEmergencyActive(input.nowWall, cfg)) {
            return EngineHealDecision(false, "emergency_pass")
        }
        if (!ScheduleAndGatePolicy.isWithinStrictWindow(input.minuteOfDay, cfg)) {
            return EngineHealDecision(false, "outside_active_window")
        }

        val cooldownMs = cfg.fishEngineHealCooldownMin * 60_000L
        val lastHeal = input.recentHealWalls.maxOrNull() ?: 0L
        if (lastHeal > 0L && (input.nowWall - lastHeal) in 0L until cooldownMs) {
            return EngineHealDecision(false, "heal_cooldown")
        }
        val inLastHour = input.recentHealWalls.count { input.nowWall - it in 0L until HOUR_MS }
        if (inLastHour >= cfg.fishEngineHealMaxPerHour) {
            return EngineHealDecision(false, "hourly_heal_cap")
        }

        val reason = if (!st.reachable) "provider_unreachable" else "engine_down:${st.enginePhase}"
        return EngineHealDecision(true, reason)
    }
}
