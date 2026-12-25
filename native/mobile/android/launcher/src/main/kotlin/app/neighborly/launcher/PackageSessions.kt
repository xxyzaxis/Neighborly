package app.neighborly.launcher

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import app.neighborly.update.FailureReason
import app.neighborly.update.Release
import app.neighborly.update.UpdateFailure
import app.neighborly.update.copyHashed
import java.io.File
import java.io.IOException

class PackageSessions(private val context: Context) {
	private val installer = context.packageManager.packageInstaller

	fun install(file: File, release: Release, onSession: (Int) -> Unit) {
		installer.mySessions.forEach { installer.abandonSession(it.sessionId) }
		val parameters = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
			setAppPackageName(release.packageName)
			setSize(release.size)
			if (Build.VERSION.SDK_INT >= 31) {
				setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
			}
		}
		try {
			val identifier = installer.createSession(parameters)
			onSession(identifier)
			installer.openSession(identifier).use { session ->
				val hash = session.openWrite("package", 0, release.size).use { output ->
					val result = file.inputStream().use { input -> copyHashed(input) { bytes, count -> output.write(bytes, 0, count) } }
					session.fsync(output)
					result
				}
				if (hash != release.sha256) {
					session.abandon()
					throw UpdateFailure(FailureReason.Corrupted)
				}
				session.commit(statusSender(identifier))
			}
		} catch (error: IOException) {
			throw UpdateFailure(FailureReason.Storage, error)
		} catch (error: SecurityException) {
			throw UpdateFailure(FailureReason.InstallBlocked, error)
		}
	}

	private fun statusSender(identifier: Int) = PendingIntent.getBroadcast(
		context,
		identifier,
		Intent(context, InstallReceiver::class.java),
		PendingIntent.FLAG_UPDATE_CURRENT or if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0,
	).intentSender
}
