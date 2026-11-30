package ir.mamad.manager

import android.media.AudioAttributes
import android.media.MediaPlayer
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.WindowManager
import androidx.appcompat.app.AppCompatActivity
import ir.mamad.manager.databinding.ActivityOrderAlertBinding
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import org.json.JSONObject

class OrderAlertActivity : AppCompatActivity() {
    private lateinit var binding: ActivityOrderAlertBinding
    private var order: ManagerOrder? = null
    private var player: MediaPlayer? = null
    private val handler = Handler(Looper.getMainLooper())
    private var ackJob: Job? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        showOverLockscreen()
        binding = ActivityOrderAlertBinding.inflate(layoutInflater)
        setContentView(binding.root)

        order = parseOrder(intent.getStringExtra(EXTRA_ORDER_JSON))
        bindOrder(order)
        playAlertSound()

        binding.gotItButton.setOnClickListener {
            stopAlertSound()
            ackAndFinish()
        }
    }

    override fun onNewIntent(intent: android.content.Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        order = parseOrder(intent.getStringExtra(EXTRA_ORDER_JSON))
        bindOrder(order)
        playAlertSound()
    }

    override fun onDestroy() {
        stopAlertSound()
        ackJob?.cancel()
        super.onDestroy()
    }

    private fun showOverLockscreen() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        }
        @Suppress("DEPRECATION")
        window.addFlags(
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
                WindowManager.LayoutParams.FLAG_ALLOW_LOCK_WHILE_SCREEN_ON or
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
        )
    }

    private fun bindOrder(order: ManagerOrder?) {
        if (order == null) {
            binding.customerName.text = "سفارش نامعتبر"
            binding.customerPhone.text = ""
            binding.repDesc.text = ""
            binding.itemsText.text = ""
            return
        }
        binding.customerName.text = order.name.ifBlank { "مشتری" }
        binding.customerPhone.text = order.phone
        binding.repDesc.text = order.repDesc.ifBlank { "بدون توضیحات" }
        binding.itemsText.text = order.itemsSummary()
    }

    private fun playAlertSound() {
        stopAlertSound()
        try {
            player = MediaPlayer.create(this, R.raw.order_alert)?.apply {
                setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                )
                start()
            }
            handler.postDelayed({ stopAlertSound() }, 3000L)
        } catch (_: Exception) {
        }
    }

    private fun stopAlertSound() {
        handler.removeCallbacksAndMessages(null)
        try {
            player?.stop()
        } catch (_: Exception) {
        }
        try {
            player?.release()
        } catch (_: Exception) {
        }
        player = null
    }

    private fun ackAndFinish() {
        val current = order
        if (current == null) {
            finish()
            return
        }
        binding.gotItButton.isEnabled = false
        ackJob = CoroutineScope(Dispatchers.IO).launch {
            try {
                val baseUrl = Prefs.getBaseUrl(this@OrderAlertActivity)
                val apiKey = Prefs.getApiKey(this@OrderAlertActivity)
                if (baseUrl.isNotBlank() && apiKey.isNotBlank()) {
                    ApiClient.ack(baseUrl, apiKey, current.id)
                }
            } catch (_: Exception) {
            } finally {
                runOnUiThread { finish() }
            }
        }
    }

    private fun parseOrder(raw: String?): ManagerOrder? {
        if (raw.isNullOrBlank()) return null
        return try {
            ManagerOrder.fromJson(JSONObject(raw))
        } catch (_: Exception) {
            null
        }
    }

    companion object {
        const val EXTRA_ORDER_JSON = "order_json"
    }
}
