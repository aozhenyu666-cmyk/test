package io.github.ccch1mneyyy.dsh_app.fish.live.service

import android.app.job.JobParameters
import android.app.job.JobService
import io.github.ccch1mneyyy.dsh_app.fish.live.core.FishLiveStore

/**
 * Persisted JobService backup that revives LiveKeeperService if both foreground service
 * and OEM alarm wakeups were suspended.
 */
class LiveKeepAliveJobService : JobService() {

    override fun onStartJob(params: JobParameters?): Boolean {
        val app = applicationContext ?: this
        FishLiveStore.init(app)
        val cfg = FishLiveStore.config(app)
        if (cfg.keeperEnabled && cfg.autoStartWatchdogEnabled) {
            if (!LiveKeeperService.isRunning) {
                LiveKeeperService.ensureRunning(app)
            }
            KeepAliveWatchdog.schedule(app)
        }
        jobFinished(params, false)
        return false
    }

    override fun onStopJob(params: JobParameters?): Boolean {
        return false
    }
}
