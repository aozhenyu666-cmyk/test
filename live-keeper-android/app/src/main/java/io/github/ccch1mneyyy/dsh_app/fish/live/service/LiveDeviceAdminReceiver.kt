package io.github.ccch1mneyyy.dsh_app.fish.live.service

import android.app.admin.DeviceAdminReceiver
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import io.github.ccch1mneyyy.dsh_app.fish.live.core.FishLiveStore

/**
 * Device administrator receiver providing two core anti-bypass guarantees:
 * 1. Prevents silent uninstallation from system launcher/settings while active.
 * 2. Allows instant [lockNow] when [LiveTamperGuard] detects repeated force-stop tampering.
 */
class LiveDeviceAdminReceiver : DeviceAdminReceiver() {

    override fun onEnabled(context: Context, intent: Intent) {
        super.onEnabled(context, intent)
        val app = context.applicationContext ?: context
        FishLiveStore.init(app)
        if (FishLiveStore.config(app).keeperEnabled) {
            LiveKeeperService.ensureRunning(app)
            KeepAliveWatchdog.schedule(app)
        }
    }

    override fun onDisableRequested(context: Context, intent: Intent): CharSequence {
        return "语锚Live 正在守护 Gemini Live 语音链路与防沉迷纪律，停用后将失去防卸载保护。"
    }

    companion object {
        fun componentName(context: Context): ComponentName {
            return ComponentName(context, LiveDeviceAdminReceiver::class.java)
        }

        fun isAdminActive(context: Context): Boolean {
            val dpm = context.getSystemService(Context.DEVICE_POLICY_SERVICE) as? DevicePolicyManager
                ?: return false
            return runCatching { dpm.isAdminActive(componentName(context)) }.getOrDefault(false)
        }

        fun requestActivationIntent(context: Context): Intent {
            return Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN).apply {
                putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, componentName(context))
                putExtra(
                    DevicePolicyManager.EXTRA_ADD_EXPLANATION,
                    "开启设备管理器后，系统将锁定语锚Live防卸载保护，并在检测到强停篡改时自动锁屏阻断。",
                )
            }
        }

        fun lockScreenNow(context: Context): Boolean {
            val dpm = context.getSystemService(Context.DEVICE_POLICY_SERVICE) as? DevicePolicyManager
                ?: return false
            val admin = componentName(context)
            return runCatching {
                if (dpm.isAdminActive(admin)) {
                    dpm.lockNow()
                    true
                } else {
                    false
                }
            }.getOrDefault(false)
        }
    }
}
