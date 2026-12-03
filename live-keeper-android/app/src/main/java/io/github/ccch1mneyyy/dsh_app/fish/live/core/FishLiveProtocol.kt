package io.github.ccch1mneyyy.dsh_app.fish.live.core

import java.security.MessageDigest

/**
 * Shared lightweight IPC contract between `FishLive` and `DSH Go (大肥鱼)`.
 */
object FishLiveProtocol {
    const val PKG_FISH_LIVE = "io.github.ccch1mneyyy.dsh_app.fish.live"
    const val PKG_DSH_FISH = "io.github.ccch1mneyyy.dsh_app.fish"
    const val PKG_DSH_BASE = "io.github.ccch1mneyyy.dsh_app"

    const val ACTION_FEED_TARGET = "io.github.ccch1mneyyy.dsh_app.fish.live.ACTION_FEED_TARGET"
    const val ACTION_LIVE_STATS_BROADCAST = "io.github.ccch1mneyyy.dsh_app.fish.live.ACTION_LIVE_STATS_BROADCAST"
    const val ACTION_SYNC_SCHEDULE_MODE = "io.github.ccch1mneyyy.dsh_app.fish.live.ACTION_SYNC_SCHEDULE_MODE"

    const val MODE_LIVE_ACTIVE = "LIVE_ACTIVE"
    const val MODE_LIVE_CO_PILOT = "LIVE_CO_PILOT"
    const val MODE_LIVE_HOT_STANDBY = "LIVE_HOT_STANDBY"
    const val MODE_TEXT_DEEP_DIVE = "TEXT_DEEP_DIVE"

    const val EXTRA_TOPIC = "topic"
    const val EXTRA_BRIEF = "brief"
    const val EXTRA_DIRECT_LIVE = "directLive"
    const val EXTRA_AUTO_LAUNCH = "autoLaunch"
    const val EXTRA_SOURCE = "source"
    const val EXTRA_MODE = "mode"
    const val EXTRA_UNTIL_WALL = "untilWall"
    const val EXTRA_REASON = "reason"
    const val EXTRA_CUE_TITLE = "cueTitle"
    const val EXTRA_CUE_BODY = "cueBody"
    const val EXTRA_ENERGY_LEVEL = "energyLevel"

    const val EXTRA_TODAY_EFFECTIVE_SEC = "todayEffectiveSec"
    const val EXTRA_LONGEST_STREAK_SEC = "longestStreakSec"
    const val EXTRA_LIVE_ONLINE = "liveOnline"
    const val EXTRA_CLOSING_NOTE = "closingNote"
    const val EXTRA_UPDATED_AT_WALL = "updatedAtWall"

    fun sha256HexUpper(bytes: ByteArray): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
        return digest.joinToString("") { "%02X".format(it.toInt() and 0xFF) }
    }
}
