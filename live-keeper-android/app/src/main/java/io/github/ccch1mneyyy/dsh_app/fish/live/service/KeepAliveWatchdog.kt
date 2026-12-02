package io.github.ccch1mneyyy.dsh_app.fish.live.service

import android.app.AlarmManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobScheduler
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import io.github.ccch1mneyyy.dsh_app.fish.live.bridge.FishLiveReceiver
import io.github.ccch1mneyyy.dsh_app.fish.live.data.FishLiveStore

/**
 * Multi-layer low-overhead keepalive scheduler:
 * - Persisted JobScheduler (survives reboot on Chinese OEMs even if BOOT_COMPLETED is delayed)
 * - Periodic Doze-tolerant AlarmManager.setAndAllowWhileIdle (5 min watchdog tick)
 * - Immediate self-restart alarm when task is swiped away or service unexpectedly dies
 */
object KeepAliveWatchdog {
    const val ACTION_KEEPALIVE_WATCHDOG = "io.github.ccch1mneyyy.dsh_app.fish.live.ACTION_KEEPALIVE_WATCHDOG"
    private const val JOB_ID = 41091
    private const val REQ_PERIODIC_ALARM = 41092
    private const val REQ_IMMEDIATE_RESTART = 41093
    private const val PERIODIC_INTERVAL_MS = 5 * 60_000L
    private const val JOB_INTERVAL_MS = 15 * 60_000L

    fun schedule(context: Context) {
        val app = context.applicationContext ?: context
        FishLiveStore.init(app)
        val cfg = FishLiveStore.config(app)
        if (!cfg.keeperEnabled || !cfg.autoStartWatchdogEnabled) {
            cancel(app)
            return
        }
        schedulePersistedJob(app)
        schedulePeriodicAlarm(app, System.currentTimeMillis() + PERIODIC_INTERVAL_MS)
    }

    fun scheduleImmediateRestart(context: Context, delayMs: Long = 1_500L) {
        val app = context.applicationContext ?: context
        FishLiveStore.init(app)
        val cfg = FishLiveStore.config(app)
        if (!cfg.keeperEnabled || !cfg.autoStartWatchdogEnabled) return
        val am = app.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        val pi = watchdogPendingIntent(app, REQ_IMMEDIATE_RESTART)
        val triggerAt = System.currentTimeMillis() + delayMs.coerceAtLeast(800L)
        runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi)
            } else {
                am.set(AlarmManager.RTC_WAKEUP, triggerAt, pi)
            }
        }
    }

    fun cancel(context: Context) {
        val app = context.applicationContext ?: context
        val am = app.getSystemService(Context.ALARM_SERVICE) as? AlarmManager
        runCatching { am?.cancel(watchdogPendingIntent(app, REQ_PERIODIC_ALARM)) }
        runCatching { am?.cancel(watchdogPendingIntent(app, REQ_IMMEDIATE_RESTART)) }
        val scheduler = app.getSystemService(Context.JOB_SCHEDULER_SERVICE) as? JobScheduler
        runCatching { scheduler?.cancel(JOB_ID) }
    }

    private fun schedulePeriodicAlarm(context: Context, triggerAtWallMs: Long) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        val pi = watchdogPendingIntent(context, REQ_PERIODIC_ALARM)
        runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtWallMs, pi)
            } else {
                am.set(AlarmManager.RTC_WAKEUP, triggerAtWallMs, pi)
            }
        }
    }

    private fun schedulePersistedJob(context: Context) {
        val scheduler = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as? JobScheduler ?: return
        val hasExisting = runCatching {
            scheduler.allPendingJobs.any { it.id == JOB_ID }
        }.getOrDefault(false)
        if (hasExisting) return
        val component = ComponentName(context, LiveKeepAliveJobService::class.java)
        val builder = JobInfo.Builder(JOB_ID, component)
            .setPersisted(true)
            .setPeriodic(JOB_INTERVAL_MS)
        runCatching { scheduler.schedule(builder.build()) }
    }

    private fun watchdogPendingIntent(context: Context, requestCode: Int): PendingIntent {
        val intent = Intent(context, FishLiveReceiver::class.java).apply {
            action = ACTION_KEEPALIVE_WATCHDOG
        }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        return PendingIntent.getBroadcast(context, requestCode, intent, flags)
    }
}
