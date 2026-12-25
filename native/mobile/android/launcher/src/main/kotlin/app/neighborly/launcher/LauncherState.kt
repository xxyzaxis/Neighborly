package app.neighborly.launcher

import app.neighborly.update.FailureReason
import app.neighborly.update.Release
import app.neighborly.update.UpdatePlan

sealed interface LauncherState {
	data object Checking : LauncherState
	data class Available(val plan: UpdatePlan.Install) : LauncherState
	data class Downloading(val done: Long, val total: Long) : LauncherState
	data object Verifying : LauncherState
	data class NeedsPermission(val release: Release) : LauncherState
	data object Installing : LauncherState
	data object Confirming : LauncherState
	data class Ready(val versionName: String) : LauncherState
	data object Managed : LauncherState
	data object Unsupported : LauncherState
	data class Failed(val reason: FailureReason, val canOpen: Boolean) : LauncherState

	val isBusy: Boolean
		get() = this is Checking || this is Downloading || this is Verifying || this is Installing || this is Confirming
}
