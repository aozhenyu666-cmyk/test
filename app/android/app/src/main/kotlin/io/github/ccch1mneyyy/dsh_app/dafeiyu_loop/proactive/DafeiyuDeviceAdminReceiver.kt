package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.proactive

import android.app.admin.DeviceAdminReceiver
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent

/**
 * OpenLock-inspired DeviceAdmin receiver preventing casual uninstallation or Force-Stop
 * bypasses while Dafeiyu focus/invincible protection is active.
 */
class DafeiyuDeviceAdminReceiver : DeviceAdminReceiver() {
    override fun onDisableRequested(context: Context, intent: Intent): CharSequence {
        runCatching {
            ProactiveRuntime.reportTamper("device_admin_disable", context.packageName)
        }
        return "大肥鱼防绕过护盾运行中：撤销设备管理器将触发 60 分钟锁机并记录篡改。"
    }

    override fun onDisabled(context: Context, intent: Intent) {
        super.onDisabled(context, intent)
        if (InvincibleGuardStore.isInvincibleActive(context)) {
            runCatching {
                ProactiveRuntime.reportTamper("device_admin_disabled", context.packageName)
            }
        }
    }

    companion object {
        fun componentName(ctx: Context): ComponentName =
            ComponentName(ctx.applicationContext, DafeiyuDeviceAdminReceiver::class.java)

        fun isAdminActive(ctx: Context): Boolean = runCatching {
            val dpm = ctx.applicationContext.getSystemService(Context.DEVICE_POLICY_SERVICE) as? DevicePolicyManager
            dpm?.isAdminActive(componentName(ctx)) == true
        }.getOrDefault(false)

        fun lockScreenNow(ctx: Context): Boolean = runCatching {
            val dpm = ctx.applicationContext.getSystemService(Context.DEVICE_POLICY_SERVICE) as? DevicePolicyManager
            if (dpm != null && dpm.isAdminActive(componentName(ctx))) {
                dpm.lockNow()
                true
            } else {
                false
            }
        }.getOrDefault(false)

        fun requestActivationIntent(ctx: Context): Intent = Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN).apply {
            putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, componentName(ctx))
            putExtra(
                DevicePolicyManager.EXTRA_ADD_EXPLANATION,
                "开启设备管理器防卸载护盾：防止冲动期直接在系统设置中卸载大肥鱼绕过锁机。",
            )
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
    }
}
