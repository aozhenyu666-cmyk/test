package io.github.ccch1mneyyy.dsh_app.fish.live.a11y

import android.accessibilityservice.AccessibilityService
import io.github.ccch1mneyyy.dsh_app.fish.live.data.FishLiveStore
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveTamperPolicy
import io.github.ccch1mneyyy.dsh_app.fish.live.core.ScheduleAndGatePolicy
import io.github.ccch1mneyyy.dsh_app.fish.live.service.LiveDeviceAdminReceiver
import io.github.ccch1mneyyy.dsh_app.fish.live.service.LiveKeeperService

/**
 * Runtime enforcement companion for [LiveTamperPolicy] inside [LiveA11yService].
 */
object LiveTamperGuard {
    fun onWindowEvaluated(
        service: AccessibilityService,
        pkg: String?,
        screenText: String,
    ) {
        val app = service.applicationContext ?: service
        FishLiveStore.init(app)
        val cfg = FishLiveStore.config(app)
        val now = System.currentTimeMillis()
        val emergencyActive = ScheduleAndGatePolicy.isEmergencyActive(now, cfg)
        val action = LiveTamperPolicy.evaluateStrike(
            enabled = cfg.keeperEnabled && cfg.antiTamperEnabled,
            emergencyBypassActive = emergencyActive,
            pkg = pkg,
            screenText = screenText,
            nowWallMs = now,
        )
        when (action) {
            LiveTamperPolicy.Action.NONE -> Unit
            LiveTamperPolicy.Action.BACK_OUT -> {
                service.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK)
                LiveKeeperService.playHeadsetRecallChimeAndSpeak(app, "已拦截强停操作。先完成当前动作，或走休战放行。")
            }
            LiveTamperPolicy.Action.LOCK_AND_HOME -> {
                service.performGlobalAction(AccessibilityService.GLOBAL_ACTION_HOME)
                if (!LiveDeviceAdminReceiver.lockScreenNow(app)) {
                    service.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK)
                }
            }
        }
    }
}
