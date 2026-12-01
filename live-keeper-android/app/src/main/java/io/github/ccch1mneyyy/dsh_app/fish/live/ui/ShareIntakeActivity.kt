package io.github.ccch1mneyyy.dsh_app.fish.live.ui

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import io.github.ccch1mneyyy.dsh_app.fish.live.a11y.GeminiLauncher
import io.github.ccch1mneyyy.dsh_app.fish.live.data.FishLiveStore
import io.github.ccch1mneyyy.dsh_app.fish.live.service.LiveKeeperService

/**
 * 接收任意 App 系统分享过来的杂乱文字，拆进投喂仓并支持直接一键灌料切 Live。
 */
class ShareIntakeActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        FishLiveStore.init(this)
        val dark = LiveTheme.isDark(this)
        LiveTheme.applyEdgeBars(window, dark)

        val sharedText = extractSharedText(intent)
        val dp = { v: Int -> LiveTheme.dp(this, v) }

        val root = ScrollView(this).apply {
            background = LiveTheme.screenBackground(dark)
        }
        val wrap = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            val p = dp(18)
            setPadding(p, dp(32), p, p)
        }
        val card = LiveTheme.makeCard(this, dark)
        card.addView(LiveTheme.makeSectionTitle(this, dark, "📥 存入 FishLive 投喂仓"))
        card.addView(LiveTheme.makeBodyText(this, dark, "支持直接丢一大段杂乱笔记/错题/想法进来，进入 Live 前自动去重整理打包。").apply {
            setPadding(0, 0, 0, dp(10))
        })

        val edit = LiveTheme.makeEditText(this, dark, "粘贴或补充要丢给 Gemini Live 的杂乱信息...").apply {
            setText(sharedText)
            minLines = 5
            maxLines = 12
        }
        card.addView(edit)

        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, dp(12), 0, 0)
        }
        val saveBtn = LiveTheme.makeSecondaryButton(this, dark, "仅存入置顶").apply {
            setOnClickListener {
                val added = FishLiveStore.addFragments(this@ShareIntakeActivity, edit.text.toString(), source = "share", pinFirst = true)
                LiveKeeperService.ensureRunning(this@ShareIntakeActivity)
                Toast.makeText(this@ShareIntakeActivity, "已收入 $added 条碎片到投喂仓", Toast.LENGTH_SHORT).show()
                finish()
            }
        }
        val launchBtn = LiveTheme.makePrimaryButton(this, "⚡ 存入并灌料进 Live").apply {
            setOnClickListener {
                FishLiveStore.addFragments(this@ShareIntakeActivity, edit.text.toString(), source = "share", pinFirst = true)
                LiveKeeperService.ensureRunning(this@ShareIntakeActivity)
                GeminiLauncher.launch(this@ShareIntakeActivity, directLive = false)
                finish()
            }
        }
        row.addView(saveBtn, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(8) })
        row.addView(launchBtn, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1.3f))
        card.addView(row)

        wrap.addView(card)
        wrap.addView(TextView(this).apply {
            text = "关闭"
            textSize = 13f
            setTextColor(LiveTheme.textSecondary(dark))
            setPadding(dp(8), dp(8), dp(8), dp(8))
            setOnClickListener { finish() }
        })
        root.addView(wrap)
        setContentView(root)
    }

    override fun onResume() {
        super.onResume()
        FishLiveStore.ownUiResumed = true
    }

    override fun onPause() {
        FishLiveStore.ownUiResumed = false
        super.onPause()
    }

    private fun extractSharedText(intent: Intent?): String {
        if (intent == null) return ""
        val parts = ArrayList<String>()
        intent.getStringExtra(Intent.EXTRA_SUBJECT)?.trim()?.takeIf { it.isNotEmpty() }?.let(parts::add)
        intent.getStringExtra(Intent.EXTRA_TEXT)?.trim()?.takeIf { it.isNotEmpty() }?.let(parts::add)
        intent.getStringArrayListExtra(Intent.EXTRA_TEXT)?.forEach {
            it?.trim()?.takeIf { s -> s.isNotEmpty() }?.let(parts::add)
        }
        return parts.joinToString("\n")
    }
}
