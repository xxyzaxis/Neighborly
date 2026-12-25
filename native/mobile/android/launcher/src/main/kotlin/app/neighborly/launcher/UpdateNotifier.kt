package app.neighborly.launcher

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import app.neighborly.brand.R as BrandR

object UpdateNotifier {
	private const val CHANNEL = "updates"
	private const val IDENTIFIER = 1

	fun createChannel(context: Context) {
		val channel = NotificationChannel(CHANNEL, context.getString(R.string.channel_updates), NotificationManager.IMPORTANCE_LOW)
		channel.description = context.getString(R.string.channel_updates_description)
		channel.setShowBadge(false)
		manager(context).createNotificationChannel(channel)
	}

	fun show(context: Context, versionName: String) {
		val intent = Intent(context, MainActivity::class.java)
			.putExtra(MainActivity.STAY, true)
			.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
		val open = PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
		val notification = Notification.Builder(context, CHANNEL)
			.setSmallIcon(BrandR.drawable.ic_notification)
			.setColor(context.getColor(BrandR.color.brand))
			.setContentTitle(context.getString(R.string.notification_title, versionName))
			.setContentText(context.getString(R.string.notification_body))
			.setContentIntent(open)
			.setAutoCancel(true)
			.setOnlyAlertOnce(true)
			.build()
		manager(context).notify(IDENTIFIER, notification)
	}

	fun clear(context: Context) = manager(context).cancel(IDENTIFIER)

	private fun manager(context: Context) = context.getSystemService(NotificationManager::class.java)
}
