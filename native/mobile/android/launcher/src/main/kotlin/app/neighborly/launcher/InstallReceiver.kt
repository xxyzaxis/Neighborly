package app.neighborly.launcher

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import app.neighborly.update.FailureReason

class InstallReceiver : BroadcastReceiver() {
	override fun onReceive(context: Context, intent: Intent) {
		val engine = (context.applicationContext as LauncherApplication).engine
		val identifier = intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1)
		when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
			PackageInstaller.STATUS_PENDING_USER_ACTION -> confirmation(intent)?.let(engine::requestConfirmation)
			PackageInstaller.STATUS_SUCCESS -> engine.installationFinished()
			PackageInstaller.STATUS_FAILURE_STORAGE -> engine.installationFailed(identifier, FailureReason.Storage)
			PackageInstaller.STATUS_FAILURE_CONFLICT -> engine.installationFailed(identifier, FailureReason.Conflict)
			PackageInstaller.STATUS_FAILURE_INVALID -> engine.installationFailed(identifier, FailureReason.Corrupted)
			PackageInstaller.STATUS_FAILURE_INCOMPATIBLE -> engine.installationFailed(identifier, FailureReason.Conflict)
			else -> engine.installationFailed(identifier, FailureReason.InstallBlocked)
		}
	}

	@Suppress("DEPRECATION")
	private fun confirmation(intent: Intent): Intent? =
		if (Build.VERSION.SDK_INT >= 33) {
			intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
		} else {
			intent.getParcelableExtra(Intent.EXTRA_INTENT)
		}
}
