package ir.mamad.manager

import android.content.Context

object Prefs {
    private const val NAME = "mamad_manager_prefs"
    private const val KEY_BASE_URL = "base_url"
    private const val KEY_API_KEY = "api_key"
    private const val KEY_LISTENING = "listening_enabled"
    private const val KEY_SEEN_IDS = "seen_order_ids"

    private fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(NAME, Context.MODE_PRIVATE)

    fun getBaseUrl(context: Context): String =
        prefs(context).getString(KEY_BASE_URL, "")?.trim().orEmpty()

    fun getApiKey(context: Context): String =
        prefs(context).getString(KEY_API_KEY, "")?.trim().orEmpty()

    fun isListeningEnabled(context: Context): Boolean =
        prefs(context).getBoolean(KEY_LISTENING, false)

    fun saveSettings(context: Context, baseUrl: String, apiKey: String) {
        prefs(context).edit()
            .putString(KEY_BASE_URL, baseUrl.trim().trimEnd('/'))
            .putString(KEY_API_KEY, apiKey.trim())
            .apply()
    }

    fun setListeningEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_LISTENING, enabled).apply()
    }

    fun getSeenIds(context: Context): MutableSet<String> {
        val raw = prefs(context).getStringSet(KEY_SEEN_IDS, emptySet()) ?: emptySet()
        return raw.toMutableSet()
    }

    fun markSeen(context: Context, id: String) {
        val next = getSeenIds(context)
        next.add(id)
        while (next.size > 100) {
            val first = next.firstOrNull() ?: break
            next.remove(first)
        }
        prefs(context).edit().putStringSet(KEY_SEEN_IDS, next).apply()
    }
}
