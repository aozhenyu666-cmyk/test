package io.github.ccch1mneyyy.dsh_app.fish.live.core

sealed interface SilenceHeartbeatAction {
    data object NONE : SilenceHeartbeatAction
    data class SPEAK_KEEPALIVE_TO_MIC(val phrase: String) : SilenceHeartbeatAction
    data class HEADSET_NUDGE(val phrase: String) : SilenceHeartbeatAction
}

/**
 * 纯 JVM 可测静默防断保活策略：
 * 当 Live 在线期间用户长时间（默认 95s）不做声，Gemini 官方侧因静音闲置超时会自动挂断并退出 Live。
 * 本策略在到达阈值时：① 若未戴耳机，外放不抢音频焦点的极短语触发手机麦拾音续命；② 若戴耳机，在耳机内轻声提示开口续命。
 */
object SilenceKeepalivePolicy {
    fun decideHeartbeat(
        nowMs: Long,
        cfg: LiveConfig,
        state: KeeperState,
        signals: LiveSignalsSnapshot,
        lastVoiceActivityMs: Long,
        lastHeartbeatMs: Long,
    ): SilenceHeartbeatAction {
        val norm = cfg.normalized()
        if (!norm.silenceKeepaliveEnabled || state != KeeperState.LIVE_ONLINE) {
            return SilenceHeartbeatAction.NONE
        }
        val intervalMs = norm.silenceKeepaliveIntervalSec * 1000L
        val baselineVoice = if (lastVoiceActivityMs > 0L) lastVoiceActivityMs else return SilenceHeartbeatAction.NONE
        if (nowMs - baselineVoice < intervalMs) {
            return SilenceHeartbeatAction.NONE
        }
        if (lastHeartbeatMs > 0L && (nowMs - lastHeartbeatMs) < intervalMs) {
            return SilenceHeartbeatAction.NONE
        }
        val phrase = norm.silenceKeepalivePhrase.ifBlank { LiveConfig.DEFAULT_SILENCE_KEEPALIVE_PHRASE }
        return if (signals.headsetConnected) {
            SilenceHeartbeatAction.HEADSET_NUDGE("静默提醒，轻声说句还在，防止 Live 自动挂断")
        } else {
            SilenceHeartbeatAction.SPEAK_KEEPALIVE_TO_MIC(phrase)
        }
    }
}
