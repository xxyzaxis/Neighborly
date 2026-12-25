package app.neighborly.launcher

import android.app.Application

class LauncherApplication : Application() {
	val engine by lazy { UpdateEngine(this) }

	override fun onCreate() {
		super.onCreate()
		UpdateNotifier.createChannel(this)
		UpdateCheckService.schedule(this)
	}
}
