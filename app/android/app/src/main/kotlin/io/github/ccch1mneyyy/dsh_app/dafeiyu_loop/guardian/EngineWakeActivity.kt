package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.guardian

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.proactive.FishLiveRelay
import io.github.ccch1mneyyy.dsh_app.runtime.DshService
import io.github.ccch1mneyyy.dsh_app.runtime.RuntimeController

/**
 * Translucent / Mist-Glass foreground trampoline used by `大肥鱼哨兵`, `语锚Live`, or self-wake
 * when Android 12+ restricts background `startForegroundService`.
 *
 * When `holdSec > 0`, stays visibly in foreground for up to `holdSec` seconds (default 10s when
 * requested by `语锚Live` or self-wake) polling `RuntimeController.phase` until `RUNNING`,
 * preventing OEM background process killers from choking cold startup, then returns cleanly.
 */
class EngineWakeActivity : Activity() {

    private val main = Handler(Looper.getMainLooper())
    private var statusView: TextView? = null
    private var pollRunnable: Runnable? = null
    private var remainingSec = 0
    private var finished = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (!isAuthorized(intent)) {
            Log.w(TAG, "rejected unauthenticated wake intent")
            finish()
            return
        }

        val holdSec = intent?.getIntExtra("holdSec", 0)?.coerceIn(0, 20) ?: 0
        EngineKeeper.markWanted(this, true, "engine_wake_activity")
        val res = DshService.ensureEngine(this)
        Log.i(TAG, "wake ensured engine: status=${res.status} holdSec=$holdSec")

        if (holdSec <= 0) {
            finish()
            return
        }

        remainingSec = holdSec
        setContentView(buildCard(holdSec))
        startPolling()
    }

    override fun onDestroy() {
        finished = true
        pollRunnable?.let { main.removeCallbacks(it) }
        pollRunnable = null
        super.onDestroy()
    }

    private fun isAuthorized(intent: Intent?): Boolean {
        if (GuardianPairing.authenticateWakeIntent(this, intent)) return true
        val declared = intent?.getStringExtra(GuardianProtocol.K_PKG).orEmpty()
        if (declared == FishLiveRelay.FISH_LIVE_PKG) {
            val actual = GuardianPairing.certSha256(this, declared)
            val own = GuardianPairing.certSha256(this, packageName)
            if (GuardianAuthCore.isValidHexSha256(actual) &&
                GuardianAuthCore.isValidHexSha256(own) &&
                actual.equals(own, ignoreCase = true)
            ) {
                return true
            }
        }
        val selfWake = intent?.getBooleanExtra("selfWake", false) == true
        if (selfWake) {
            if (callingPackage == packageName) return true
            val token = intent.getStringExtra("selfToken").orEmpty()
            if (EngineKeeper.consumeSelfWakeToken(token)) return true
        }
        return false
    }

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density + 0.5f).toInt()

    private fun buildCard(holdSec: Int): LinearLayout {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.argb(140, 18, 24, 38))
            setPadding(dp(24), dp(24), dp(24), dp(24))
        }
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            val p = dp(18)
            setPadding(p, p, p, p)
            background = GradientDrawable().apply {
                cornerRadius = dp(18).toFloat()
                setColor(Color.argb(245, 244, 247, 255))
                setStroke(dp(1), Color.parseColor("#2D5CF6"))
            }
        }
        card.addView(TextView(this).apply {
            text = "🐟 正在稳住拉起大肥鱼引擎"
            textSize = 16.5f
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(Color.parseColor("#1E232E"))
        })
        val st = TextView(this).apply {
            text = "当前阶段：启动中 · 剩余 ${holdSec}s"
            textSize = 13.5f
            setTextColor(Color.parseColor("#475569"))
            setPadding(0, dp(8), 0, dp(14))
        }
        statusView = st
        card.addView(st)

        card.addView(Button(this).apply {
            text = "收起到后台"
            isAllCaps = false
            setTextColor(Color.WHITE)
            background = GradientDrawable().apply {
                cornerRadius = dp(12).toFloat()
                setColor(Color.parseColor("#2D5CF6"))
            }
            setOnClickListener { closeCleanly() }
        })
        root.addView(card)
        return root
    }

    private fun startPolling() {
        val r = object : Runnable {
            override fun run() {
                if (finished) return
                val ctrl = runCatching { RuntimeController.get(this@EngineWakeActivity) }.getOrNull()
                val phase = ctrl?.phase
                if (phase == RuntimeController.Phase.RUNNING) {
                    statusView?.text = "✅ 引擎已就绪（RUNNING），正在返回…"
                    main.postDelayed({ closeCleanly() }, 1_500L)
                    return
                }
                if (phase == RuntimeController.Phase.INSTALLED || phase == RuntimeController.Phase.ERROR) {
                    runCatching { DshService.ensureEngine(this@EngineWakeActivity) }
                }
                remainingSec -= 1
                statusView?.text = "当前阶段：${phase?.wire ?: "starting"} · 剩余 ${remainingSec.coerceAtLeast(0)}s"
                if (remainingSec <= 0) {
                    closeCleanly()
                    return
                }
                main.postDelayed(this, 1_000L)
            }
        }
        pollRunnable = r
        main.postDelayed(r, 1_000L)
    }

    private fun closeCleanly() {
        if (finished) return
        finished = true
        pollRunnable?.let { main.removeCallbacks(it) }
        pollRunnable = null
        runCatching { moveTaskToBack(true) }
        finish()
    }

    companion object {
        private const val TAG = "FishEngineWake"
    }
}
