package io.github.ccch1mneyyy.dsh_app.fish.live.ui

import android.app.Activity
import android.os.Bundle
import io.github.ccch1mneyyy.dsh_app.fish.live.a11y.GeminiLauncher
import io.github.ccch1mneyyy.dsh_app.fish.live.data.FishLiveStore
import io.github.ccch1mneyyy.dsh_app.fish.live.service.LiveKeeperService

class QuickLaunchActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        FishLiveStore.init(this)
        LiveKeeperService.ensureRunning(this)
        val direct = intent?.action == ACTION_DIRECT_LIVE
        GeminiLauncher.launch(this, directLive = direct)
        finish()
    }

    companion object {
        const val ACTION_DIRECT_LIVE = "io.github.ccch1mneyyy.dsh_app.fish.live.ACTION_DIRECT_LIVE"
        const val ACTION_INJECT_LIVE = "io.github.ccch1mneyyy.dsh_app.fish.live.ACTION_INJECT_LIVE"
    }
}
