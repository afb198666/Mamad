package ir.mamad.manager

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat

object NotificationHelper {
    const val LISTENING_CHANNEL_ID = "mamad_listening"
    const val ALERT_CHANNEL_ID = "mamad_order_alert"
    const val LISTENING_NOTIFICATION_ID = 1001
    const val ALERT_NOTIFICATION_ID = 1002

    fun ensureChannels(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(NotificationManager::class.java) ?: return

        val listening = NotificationChannel(
            LISTENING_CHANNEL_ID,
            context.getString(R.string.listening_channel_name),
            NotificationManager.IMPORTANCE_LOW
        )
        val alert = NotificationChannel(
            ALERT_CHANNEL_ID,
            context.getString(R.string.alert_channel_name),
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            setBypassDnd(true)
            enableVibration(true)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        manager.createNotificationChannel(listening)
        manager.createNotificationChannel(alert)
    }

    fun buildListeningNotification(context: Context): Notification {
        ensureChannels(context)
        val open = PendingIntent.getActivity(
            context,
            0,
            Intent(context, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(context, LISTENING_CHANNEL_ID)
            .setContentTitle(context.getString(R.string.listening_notification_title))
            .setContentText(context.getString(R.string.listening_notification_text))
            .setSmallIcon(R.drawable.ic_notification)
            .setContentIntent(open)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .build()
    }

    fun showOrderAlertNotification(context: Context, order: ManagerOrder) {
        ensureChannels(context)
        val intent = Intent(context, OrderAlertActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(OrderAlertActivity.EXTRA_ORDER_JSON, orderToJson(order))
        }
        val fullScreen = PendingIntent.getActivity(
            context,
            order.id.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notification = NotificationCompat.Builder(context, ALERT_CHANNEL_ID)
            .setContentTitle(context.getString(R.string.new_order_title))
            .setContentText("${order.name} — ${order.phone}")
            .setSmallIcon(R.drawable.ic_notification)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setContentIntent(fullScreen)
            .setFullScreenIntent(fullScreen, true)
            .build()

        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        manager.notify(ALERT_NOTIFICATION_ID + (order.id.hashCode() and 0xffff), notification)
    }

    fun orderToJson(order: ManagerOrder): String {
        val items = order.items.joinToString(",") { item ->
            """{"id":${jsonStr(item.id)},"name":${jsonStr(item.name)},"qty":${item.qty},"price":${item.price}}"""
        }
        return """{"id":${jsonStr(order.id)},"createdAt":${jsonStr(order.createdAt)},"name":${jsonStr(order.name)},"phone":${jsonStr(order.phone)},"rep_desc":${jsonStr(order.repDesc)},"items":[$items]}"""
    }

    private fun jsonStr(value: String): String =
        "\"" + value
            .replace("\\", "\\\\")
            .replace("\"", "\\\"")
            .replace("\n", "\\n")
            .replace("\r", "") + "\""
}
