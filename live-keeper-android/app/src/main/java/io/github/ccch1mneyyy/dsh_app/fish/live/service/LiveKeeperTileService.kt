package io.github.ccch1mneyyy.dsh_app.fish.live.service

import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import io.github.ccch1mneyyy.dsh_app.fish.live.core.SessionLedger
import io.github.ccch1mneyyy.dsh_app.fish.live.data.FishLiveStore

/**
 * 手机下拉控制中心磁贴：显示当前严控开关与今日 Live 保持时长，点一下切换开关。
 */
class LiveKeeperTileService : TileService() {

    override fun onStartListening() {
        super.onStartListening()
        refreshTile()
    }

    override fun onClick() {
        super.onClick()
        FishLiveStore.init(this)
        val next = FishLiveStore.updateConfig(this) { it.copy(keeperEnabled = !it.keeperEnabled) }
        if (next.keeperEnabled) {
            LiveKeeperService.ensureRunning(this)
        }
        refreshTile()
    }

    private fun refreshTile() {
        val tile = qsTile ?: return
        FishLiveStore.init(this)
        val cfg = FishLiveStore.config(this)
        val today = FishLiveStore.ledger(this).summaryFor(FishLiveStore.todayKey()).totalEffectiveSec
        tile.state = if (cfg.keeperEnabled) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
        tile.label = if (cfg.keeperEnabled) "Live严控·${SessionLedger.formatDuration(today)}" else "Live严控:关"
        tile.updateTile()
    }
}
