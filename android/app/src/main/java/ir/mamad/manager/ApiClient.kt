package ir.mamad.manager

import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL

object ApiClient {
    fun fetchPending(baseUrl: String, apiKey: String): List<ManagerOrder> {
        val url = URL("${baseUrl.trimEnd('/')}/api/manager/pending")
        val conn = (url.openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 8000
            readTimeout = 8000
            setRequestProperty("Accept", "application/json")
            setRequestProperty("X-Manager-Key", apiKey)
        }
        try {
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val body = stream?.let { readAll(it) }.orEmpty()
            if (code !in 200..299) {
                throw IllegalStateException("pending_http_$code:$body")
            }
            val json = JSONObject(body)
            if (!json.optBoolean("ok", false)) {
                throw IllegalStateException(json.optString("error", "pending_failed"))
            }
            val ordersJson = json.optJSONArray("orders") ?: return emptyList()
            val out = mutableListOf<ManagerOrder>()
            for (i in 0 until ordersJson.length()) {
                val row = ordersJson.optJSONObject(i) ?: continue
                val order = ManagerOrder.fromJson(row)
                if (order.id.isNotBlank()) out.add(order)
            }
            return out
        } finally {
            conn.disconnect()
        }
    }

    fun ack(baseUrl: String, apiKey: String, orderId: String): Boolean {
        val url = URL("${baseUrl.trimEnd('/')}/api/manager/ack")
        val conn = (url.openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 8000
            readTimeout = 8000
            doOutput = true
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
            setRequestProperty("Accept", "application/json")
            setRequestProperty("X-Manager-Key", apiKey)
        }
        try {
            OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { writer ->
                writer.write(JSONObject().put("id", orderId).toString())
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val body = stream?.let { readAll(it) }.orEmpty()
            if (code !in 200..299) return false
            val json = JSONObject(body)
            return json.optBoolean("ok", false)
        } finally {
            conn.disconnect()
        }
    }

    private fun readAll(stream: java.io.InputStream): String {
        BufferedReader(InputStreamReader(stream, Charsets.UTF_8)).use { reader ->
            return reader.readText()
        }
    }
}
