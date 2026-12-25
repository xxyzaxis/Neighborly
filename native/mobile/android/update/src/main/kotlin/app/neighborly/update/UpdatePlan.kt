package app.neighborly.update

data class InstalledPackage(
	val versionCode: Long,
	val versionName: String,
	val signedByUs: Boolean,
	val managedByStore: Boolean,
)

sealed interface UpdatePlan {
	data object ManagedElsewhere : UpdatePlan
	data object Current : UpdatePlan
	data class Unsupported(val release: Release) : UpdatePlan
	data class Install(val release: Release, val isUpdate: Boolean, val canOpenInstalled: Boolean) : UpdatePlan
}

fun planUpdate(manifest: Manifest, installed: InstalledPackage?, launcherVersionCode: Long, sdk: Int): UpdatePlan {
	if (installed != null && (!installed.signedByUs || installed.managedByStore)) return UpdatePlan.ManagedElsewhere
	val app = manifest.app
	if (installed == null || app.versionCode > installed.versionCode) {
		if (app.minimumSdk > sdk) return if (installed == null) UpdatePlan.Unsupported(app) else UpdatePlan.Current
		return UpdatePlan.Install(app, isUpdate = installed != null, canOpenInstalled = installed != null && !app.required)
	}
	val launcher = manifest.launcher
	if (launcher != null && launcher.versionCode > launcherVersionCode && launcher.minimumSdk <= sdk) {
		return UpdatePlan.Install(launcher, isUpdate = true, canOpenInstalled = !launcher.required)
	}
	return UpdatePlan.Current
}
