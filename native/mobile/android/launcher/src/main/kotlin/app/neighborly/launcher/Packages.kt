package app.neighborly.launcher

import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import app.neighborly.update.FailureReason
import app.neighborly.update.InstalledPackage
import app.neighborly.update.Release
import app.neighborly.update.UpdateFailure
import app.neighborly.update.copyHashed
import java.io.ByteArrayInputStream
import java.io.File

class Packages(private val context: Context) {
	private val manager = context.packageManager

	fun installedApp(): InstalledPackage? {
		val info = packageInfo(BuildConfig.APP_PACKAGE) ?: return null
		return InstalledPackage(
			versionCode = info.versionNumber(),
			versionName = info.versionName.orEmpty(),
			signedByUs = sharesSigner(info),
			managedByStore = installerOf(BuildConfig.APP_PACKAGE) == "com.android.vending",
		)
	}

	fun launchIntent(): Intent? = manager.getLaunchIntentForPackage(BuildConfig.APP_PACKAGE)

	fun requireTrusted(file: File, release: Release) {
		val archive = manager.getPackageArchiveInfo(file.path, SIGNING_FLAGS)
			?: throw UpdateFailure(FailureReason.Corrupted)
		if (archive.packageName != release.packageName || archive.versionNumber() != release.versionCode) {
			throw UpdateFailure(FailureReason.Untrusted)
		}
		if (!sharesSigner(archive)) throw UpdateFailure(FailureReason.WrongSigner)
	}

	private fun sharesSigner(info: PackageInfo): Boolean {
		val own = packageInfo(context.packageName)?.signerHashes().orEmpty()
		return info.signerHashes().any { it in own }
	}

	private fun packageInfo(name: String): PackageInfo? = try {
		manager.getPackageInfo(name, SIGNING_FLAGS)
	} catch (_: PackageManager.NameNotFoundException) {
		null
	}

	@Suppress("DEPRECATION")
	private fun installerOf(name: String): String? =
		if (Build.VERSION.SDK_INT >= 30) manager.getInstallSourceInfo(name).installingPackageName else manager.getInstallerPackageName(name)

	@Suppress("DEPRECATION")
	private fun PackageInfo.versionNumber(): Long = if (Build.VERSION.SDK_INT >= 28) longVersionCode else versionCode.toLong()

	@Suppress("DEPRECATION")
	private fun PackageInfo.signerHashes(): Set<String> {
		val info = if (Build.VERSION.SDK_INT >= 28) signingInfo else null
		val certificates = when {
			Build.VERSION.SDK_INT < 28 || info == null -> signatures
			info.hasMultipleSigners() -> info.apkContentsSigners
			else -> info.signingCertificateHistory
		}
		return certificates.orEmpty().filterNotNull().map { copyHashed(ByteArrayInputStream(it.toByteArray())) { _, _ -> } }.toSet()
	}

	private companion object {
		@Suppress("DEPRECATION")
		val SIGNING_FLAGS =
			if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
	}
}
