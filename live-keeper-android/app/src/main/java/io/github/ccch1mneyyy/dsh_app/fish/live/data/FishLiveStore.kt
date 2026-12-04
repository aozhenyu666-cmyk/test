package io.github.ccch1mneyyy.dsh_app.fish.live.data

import android.content.Context
import android.os.SystemClock
import io.github.ccch1mneyyy.dsh_app.fish.live.core.BlackboxRun
import io.github.ccch1mneyyy.dsh_app.fish.live.core.BriefBuilder
import io.github.ccch1mneyyy.dsh_app.fish.live.core.BriefTemplate
import io.github.ccch1mneyyy.dsh_app.fish.live.core.DafeiyuEngineStatus
import io.github.ccch1mneyyy.dsh_app.fish.live.core.DiagnosticBlackbox
import io.github.ccch1mneyyy.dsh_app.fish.live.core.FragmentItem
import io.github.ccch1mneyyy.dsh_app.fish.live.core.FragmentPacker
import io.github.ccch1mneyyy.dsh_app.fish.live.core.KeeperState
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveConfig
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveSignalsSnapshot
import io.github.ccch1mneyyy.dsh_app.fish.live.core.SessionLedger
import java.io.File
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.concurrent.CopyOnWriteArraySet

object FishLiveStore {
    private val lock = Any()
    private val listeners = CopyOnWriteArraySet<() -> Unit>()

    @Volatile private var initialized = false
    private lateinit var dir: File

    @Volatile private var cachedConfig = LiveConfig()
    @Volatile private var cachedFragments = emptyList<FragmentItem>()
    @Volatile private var cachedTemplates = BriefTemplate.DEFAULTS
    @Volatile private var cachedLedger = SessionLedger()
    @Volatile private var cachedBlackbox = DiagnosticBlackbox()
    @Volatile private var extraCommand: String = ""

    // Transient runtime states (single-process in-memory, fast & race-free)
    @Volatile var currentState: KeeperState = KeeperState.STANDBY
    @Volatile var currentReason: String = "init"
    @Volatile var ownUiResumed: Boolean = false
    @Volatile var latestSignals: LiveSignalsSnapshot = LiveSignalsSnapshot()
    @Volatile var connectingUntilElapsedMs: Long = 0L
    @Volatile var connectingUntilWallMs: Long = 0L
    @Volatile var textWindowUntilWallMs: Long = 0L
    @Volatile var geminiTextEnteredWallMs: Long = 0L
    @Volatile var geminiTextFreeUntilWallMs: Long = 0L
    @Volatile var geminiTextLaunchGraceUntilWallMs: Long = 0L
    @Volatile var nonSafeEscapeEnteredWallMs: Long = 0L
    @Volatile var lastLiveOnlineWallMs: Long = 0L
    @Volatile var lastVoiceActivityWallMs: Long = 0L
    @Volatile var lastSilenceHeartbeatWallMs: Long = 0L
    @Volatile var lastAutoPullWallMs: Long = 0L
    @Volatile var lastHeadsetRecallWallMs: Long = 0L
    @Volatile var lastSniffedClipboard: String = ""
    @Volatile var activeScalpelIndex: Int = 2 // default ③ 变更要素预测结果
    @Volatile var activeCueFragIndex: Int = 0
    @Volatile var dafeiyuScheduleMode: String = io.github.ccch1mneyyy.dsh_app.fish.live.core.FishLiveProtocol.MODE_LIVE_ACTIVE
    @Volatile var dafeiyuScheduleUntilMs: Long = 0L
    @Volatile var dafeiyuScheduleReason: String = ""
    @Volatile var dafeiyuCueTitle: String = ""
    @Volatile var dafeiyuCueBody: String = ""
    @Volatile var dafeiyuEnergyLevel: String = ""
    @Volatile var latestDafeiyuStatus: DafeiyuEngineStatus = DafeiyuEngineStatus()
    val recentEngineHealWalls = ArrayList<Long>(8)

    fun init(context: Context) {
        if (initialized) return
        synchronized(lock) {
            if (initialized) return
            val appCtx = context.applicationContext ?: context
            dir = File(appCtx.filesDir, "fish_live").apply { mkdirs() }
            cachedConfig = LiveConfig.fromJson(readFile("config.json"))
            cachedFragments = FragmentItem.decodeList(readFile("fragments.json"))
            cachedTemplates = BriefTemplate.decodeList(readFile("templates.json"))
            cachedLedger = SessionLedger.fromJson(readFile("ledger.json"))
            cachedBlackbox = DiagnosticBlackbox.fromJson(readFile("blackbox.json"))
            extraCommand = readFile("extra_command.txt")
            initialized = true
        }
    }

    fun addListener(l: () -> Unit) {
        listeners.add(l)
    }

    fun removeListener(l: () -> Unit) {
        listeners.remove(l)
    }

    fun notifyChanged() {
        for (l in listeners) {
            runCatching { l() }
        }
    }

    fun config(context: Context): LiveConfig {
        init(context)
        return cachedConfig
    }

    fun updateConfig(context: Context, transform: (LiveConfig) -> LiveConfig): LiveConfig {
        init(context)
        val next = synchronized(lock) {
            val updated = transform(cachedConfig).normalized()
            cachedConfig = updated
            writeFile("config.json", updated.toJson())
            updated
        }
        notifyChanged()
        return next
    }

    fun fragments(context: Context): List<FragmentItem> {
        init(context)
        return cachedFragments
    }

    fun openFragmentsSorted(context: Context): List<FragmentItem> =
        fragments(context)
            .filter { it.status == FragmentItem.STATUS_OPEN }
            .sortedWith(compareByDescending<FragmentItem> { it.pinned }.thenByDescending { it.createdAt })

    fun addFragments(context: Context, rawText: String, source: String = "manual", pinFirst: Boolean = false): Int {
        init(context)
        val now = System.currentTimeMillis()
        val parsed = FragmentPacker.splitMessyInput(rawText, source, now)
        if (parsed.isEmpty()) return 0
        var added = 0
        synchronized(lock) {
            val existingKeys = cachedFragments
                .filter { it.status == FragmentItem.STATUS_OPEN }
                .map { FragmentPacker.dedupKey(FragmentPacker.normalizeLine(it.text)) }
                .toHashSet()
            val toAdd = ArrayList<FragmentItem>()
            for ((idx, item) in parsed.withIndex()) {
                val k = FragmentPacker.dedupKey(item.text)
                if (k.isNotEmpty() && existingKeys.add(k)) {
                    toAdd.add(if (pinFirst && idx == 0) item.copy(pinned = true) else item)
                }
            }
            if (toAdd.isNotEmpty()) {
                cachedFragments = (toAdd + cachedFragments).take(500)
                writeFile("fragments.json", FragmentItem.encodeList(cachedFragments))
                added = toAdd.size
            }
        }
        if (added > 0) notifyChanged()
        return added
    }

    fun togglePin(context: Context, id: String) {
        init(context)
        synchronized(lock) {
            cachedFragments = cachedFragments.map {
                if (it.id == id) it.copy(pinned = !it.pinned) else it
            }
            writeFile("fragments.json", FragmentItem.encodeList(cachedFragments))
        }
        notifyChanged()
    }

    fun markFragmentDone(context: Context, id: String, done: Boolean = true) {
        init(context)
        synchronized(lock) {
            cachedFragments = cachedFragments.map {
                if (it.id == id) it.copy(status = if (done) FragmentItem.STATUS_DONE else FragmentItem.STATUS_OPEN) else it
            }
            writeFile("fragments.json", FragmentItem.encodeList(cachedFragments))
        }
        notifyChanged()
    }

    fun markFragmentsDone(context: Context, ids: List<String>): Int {
        if (ids.isEmpty()) return 0
        init(context)
        val set = ids.toSet()
        var count = 0
        synchronized(lock) {
            cachedFragments = cachedFragments.map {
                if (it.id in set && it.status != FragmentItem.STATUS_DONE) {
                    count++
                    it.copy(status = FragmentItem.STATUS_DONE)
                } else it
            }
            if (count > 0) writeFile("fragments.json", FragmentItem.encodeList(cachedFragments))
        }
        if (count > 0) notifyChanged()
        return count
    }

    fun deleteFragment(context: Context, id: String) {
        init(context)
        synchronized(lock) {
            cachedFragments = cachedFragments.filterNot { it.id == id }
            writeFile("fragments.json", FragmentItem.encodeList(cachedFragments))
        }
        notifyChanged()
    }

    fun templates(context: Context): List<BriefTemplate> {
        init(context)
        return cachedTemplates
    }

    fun activeTemplate(context: Context): BriefTemplate {
        val cfg = config(context)
        val list = templates(context)
        return list.firstOrNull { it.id == cfg.activeTemplateId } ?: list.first()
    }

    fun saveTemplate(context: Context, updated: BriefTemplate) {
        init(context)
        synchronized(lock) {
            val replaced = cachedTemplates.map { if (it.id == updated.id) updated else it }
            cachedTemplates = if (replaced.any { it.id == updated.id }) replaced else replaced + updated
            writeFile("templates.json", BriefTemplate.encodeList(cachedTemplates))
        }
        notifyChanged()
    }

    fun getExtraCommand(context: Context): String {
        init(context)
        return extraCommand
    }

    fun setExtraCommand(context: Context, cmd: String) {
        init(context)
        synchronized(lock) {
            extraCommand = cmd.take(600)
            writeFile("extra_command.txt", extraCommand)
        }
        notifyChanged()
    }

    fun buildCurrentBrief(context: Context): Pair<String, List<String>> {
        val cfg = config(context)
        val tpl = activeTemplate(context)
        val packed = FragmentPacker.pack(fragments(context))
        val brief = BriefBuilder.build(
            template = tpl,
            packed = packed,
            extraCommand = getExtraCommand(context),
            checkMode = cfg.checkMode,
        )
        updateLedger(context) { it.withPendingFeed(packed.includedIds, packed.preview) }
        return brief to packed.includedIds
    }

    fun ledger(context: Context): SessionLedger {
        init(context)
        return cachedLedger
    }

    fun updateLedger(context: Context, persist: Boolean = true, transform: (SessionLedger) -> SessionLedger): SessionLedger {
        init(context)
        val next = synchronized(lock) {
            val updated = transform(cachedLedger)
            cachedLedger = updated
            if (persist) writeFile("ledger.json", updated.toJson())
            updated
        }
        return next
    }

    fun persistLedgerNow(context: Context) {
        init(context)
        synchronized(lock) {
            writeFile("ledger.json", cachedLedger.toJson())
        }
    }

    fun blackbox(context: Context): DiagnosticBlackbox {
        init(context)
        return cachedBlackbox
    }

    fun recordBlackboxRun(context: Context, run: BlackboxRun) {
        init(context)
        synchronized(lock) {
            cachedBlackbox = cachedBlackbox.record(run)
            writeFile("blackbox.json", cachedBlackbox.toJson())
        }
        notifyChanged()
    }

    fun clearBlackbox(context: Context) {
        init(context)
        synchronized(lock) {
            cachedBlackbox = DiagnosticBlackbox()
            writeFile("blackbox.json", cachedBlackbox.toJson())
        }
        notifyChanged()
    }

    fun armConnectingWindow(seconds: Int) {
        val ms = seconds.coerceIn(5, 60) * 1000L
        connectingUntilElapsedMs = SystemClock.elapsedRealtime() + ms
        connectingUntilWallMs = System.currentTimeMillis() + ms
    }

    fun clearConnectingWindow() {
        connectingUntilElapsedMs = 0L
        connectingUntilWallMs = 0L
    }

    fun isInConnectingWindow(): Boolean = SystemClock.elapsedRealtime() < connectingUntilElapsedMs

    fun isInTextLaunchGrace(nowWall: Long = System.currentTimeMillis()): Boolean =
        geminiTextLaunchGraceUntilWallMs > nowWall

    fun todayKey(nowWall: Long = System.currentTimeMillis()): String =
        SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(nowWall))

    fun formatTimeHm(wallMs: Long): String =
        SimpleDateFormat("HH:mm", Locale.US).format(Date(wallMs))

    fun minuteOfDay(nowWall: Long = System.currentTimeMillis()): Int {
        val cal = Calendar.getInstance().apply { timeInMillis = nowWall }
        return cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE)
    }

    private fun readFile(name: String): String = runCatching {
        val f = File(dir, name)
        if (f.exists()) f.readText(Charsets.UTF_8) else ""
    }.getOrDefault("")

    private fun writeFile(name: String, content: String) {
        runCatching {
            val target = File(dir, name)
            val tmp = File(dir, "$name.tmp")
            tmp.writeText(content, Charsets.UTF_8)
            if (!tmp.renameTo(target)) {
                target.writeText(content, Charsets.UTF_8)
                tmp.delete()
            }
        }
    }
}
