package ir.mamad.manager

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        if (intent?.action != Intent.ACTION_BOOT_COMPLETED) return
        if (!Prefs.isListeningEnabled(context)) return
        if (Prefs.getBaseUrl(context).isBlank() || Prefs.getApiKey(context).isBlank()) return
        ListeningService.start(context)
    }
}
