package app.neighborly.android

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.net.toUri
import app.neighborly.brand.R as BrandR

object Notifier {
	enum class Channel(val id: String, val label: Int, val description: Int, val importance: Int) {
		Messages("messages", R.string.channel_messages, R.string.channel_messages_description, NotificationManager.IMPORTANCE_DEFAULT),
		Alerts("alerts", R.string.channel_alerts, R.string.channel_alerts_description, NotificationManager.IMPORTANCE_HIGH),
		Activity("activity", R.string.channel_activity, R.string.channel_activity_description, NotificationManager.IMPORTANCE_LOW),
	}

	fun createChannels(context: Context) {
		val channels = Channel.entries.map { channel ->
			NotificationChannel(channel.id, context.getString(channel.label), channel.importance).apply {
				description = context.getString(channel.description)
			}
		}
		context.getSystemService(NotificationManager::class.java).createNotificationChannels(channels)
	}

	fun isAllowed(context: Context): Boolean =
		Build.VERSION.SDK_INT < 33 || context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

	fun show(context: Context, channel: Channel, tag: String, title: String, body: String, path: String) {
		if (!isAllowed(context)) return
		val address = SiteAddress(BuildConfig.ORIGIN).fromLink("neighborly:///${path.trimStart('/')}".toUri()) ?: return
		val intent = Intent(Intent.ACTION_VIEW, address.toUri(), context, MainActivity::class.java)
		val open = PendingIntent.getActivity(context, tag.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
		val notification = Notification.Builder(context, channel.id)
			.setSmallIcon(BrandR.drawable.ic_notification)
			.setColor(context.getColor(BrandR.color.brand))
			.setContentTitle(title)
			.setContentText(body)
			.setStyle(Notification.BigTextStyle().bigText(body))
			.setVisibility(Notification.VISIBILITY_PRIVATE)
			.setContentIntent(open)
			.setAutoCancel(true)
			.build()
		context.getSystemService(NotificationManager::class.java).notify(tag, 1, notification)
	}
}
