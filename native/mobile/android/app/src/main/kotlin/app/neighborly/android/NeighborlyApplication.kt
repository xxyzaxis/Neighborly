package app.neighborly.android

import android.app.Application
import android.webkit.WebView

class NeighborlyApplication : Application() {
	override fun onCreate() {
		super.onCreate()
		WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
		Notifier.createChannels(this)
	}
}
