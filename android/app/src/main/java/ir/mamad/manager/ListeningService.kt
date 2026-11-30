package ir.mamad.manager

import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.IBinder
import android.os.PowerManager
import androidx.core.content.ContextCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class ListeningService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var loopJob: Job? = null
    private var wakeLock: PowerManager.WakeLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        NotificationHelper.ensureChannels(this)
        val pm = getSystemService(PowerManager::class.java)
        wakeLock = pm?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "mamad:listening")?.apply {
            setReferenceCounted(false)
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startForeground(
            NotificationHelper.LISTENING_NOTIFICATION_ID,
            NotificationHelper.buildListeningNotification(this)
        )
        Prefs.setListeningEnabled(this, true)
        acquireWakeLock()
        if (loopJob == null || loopJob?.isActive != true) {
            loopJob = scope.launch { pollLoop() }
        }
        return START_STICKY
    }

    override fun onDestroy() {
        loopJob?.cancel()
        loopJob = null
        releaseWakeLock()
        scope.cancel()
        super.onDestroy()
    }

    private fun acquireWakeLock() {
        try {
            wakeLock?.acquire(60 * 60 * 1000L)
        } catch (_: Exception) {
        }
    }

    private fun releaseWakeLock() {
        try {
            if (wakeLock?.isHeld == true) wakeLock?.release()
        } catch (_: Exception) {
        }
    }

    private suspend fun pollLoop() {
        while (scope.isActive) {
            acquireWakeLock()
            try {
                val baseUrl = Prefs.getBaseUrl(this)
                val apiKey = Prefs.getApiKey(this)
                if (baseUrl.isNotBlank() && apiKey.isNotBlank()) {
                    val orders = ApiClient.fetchPending(baseUrl, apiKey)
                    val seen = Prefs.getSeenIds(this)
                    for (order in orders) {
                        if (order.id in seen) continue
                        Prefs.markSeen(this, order.id)
                        withContext(Dispatchers.Main) {
                            openOrder(order)
                        }
                        // One alert at a time; next poll will catch remaining.
                        break
                    }
                }
            } catch (_: Exception) {
                // Keep polling even if one request fails.
            }
            delay(POLL_MS)
        }
    }

    private fun openOrder(order: ManagerOrder) {
        NotificationHelper.showOrderAlertNotification(this, order)
        val intent = Intent(this, OrderAlertActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            putExtra(OrderAlertActivity.EXTRA_ORDER_JSON, NotificationHelper.orderToJson(order))
        }
        startActivity(intent)
    }

    companion object {
        private const val POLL_MS = 2000L

        fun start(context: Context) {
            val intent = Intent(context, ListeningService::class.java)
            ContextCompat.startForegroundService(context, intent)
        }

        fun stop(context: Context) {
            Prefs.setListeningEnabled(context, false)
            context.stopService(Intent(context, ListeningService::class.java))
        }
    }
}
