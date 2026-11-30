package ir.mamad.manager

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import ir.mamad.manager.databinding.ActivityMainBinding

class MainActivity : AppCompatActivity() {
    private lateinit var binding: ActivityMainBinding

    private val notificationPermission = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { /* continue regardless; service still works */ }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        NotificationHelper.ensureChannels(this)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        binding.baseUrlInput.setText(Prefs.getBaseUrl(this))
        binding.apiKeyInput.setText(Prefs.getApiKey(this))
        refreshUi()

        binding.saveButton.setOnClickListener {
            val baseUrl = binding.baseUrlInput.text?.toString().orEmpty()
            val apiKey = binding.apiKeyInput.text?.toString().orEmpty()
            if (baseUrl.isBlank() || apiKey.isBlank()) {
                Toast.makeText(this, "آدرس سرور و کلید مدیر لازم است", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            Prefs.saveSettings(this, baseUrl, apiKey)
            Toast.makeText(this, "ذخیره شد", Toast.LENGTH_SHORT).show()
        }

        binding.toggleButton.setOnClickListener {
            if (Prefs.isListeningEnabled(this) && isServiceLikelyRunning()) {
                ListeningService.stop(this)
                refreshUi()
            } else {
                ensureNotificationPermission()
                val baseUrl = binding.baseUrlInput.text?.toString().orEmpty()
                val apiKey = binding.apiKeyInput.text?.toString().orEmpty()
                if (baseUrl.isBlank() || apiKey.isBlank()) {
                    Toast.makeText(this, "اول تنظیمات را ذخیره کنید", Toast.LENGTH_SHORT).show()
                    return@setOnClickListener
                }
                Prefs.saveSettings(this, baseUrl, apiKey)
                ListeningService.start(this)
                refreshUi()
            }
        }
    }

    override fun onResume() {
        super.onResume()
        refreshUi()
    }

    private fun refreshUi() {
        val running = Prefs.isListeningEnabled(this)
        binding.statusText.setText(
            if (running) R.string.status_running else R.string.status_idle
        )
        binding.toggleButton.setText(
            if (running) R.string.btn_stop else R.string.btn_start
        )
    }

    private fun isServiceLikelyRunning(): Boolean = Prefs.isListeningEnabled(this)

    private fun ensureNotificationPermission() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
        val granted = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.POST_NOTIFICATIONS
        ) == PackageManager.PERMISSION_GRANTED
        if (!granted) {
            notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }
}
