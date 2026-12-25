package app.neighborly.launcher

import android.content.Context
import android.text.format.Formatter
import app.neighborly.update.FailureReason
import app.neighborly.update.Release

enum class ScreenAction(val label: Int) {
	Install(R.string.install_action),
	Update(R.string.update_action),
	Open(R.string.open_action),
	Skip(R.string.later_action),
	Stop(R.string.stop_action),
	Permission(R.string.permission_action),
	Confirm(R.string.confirm_action),
	Notify(R.string.notify_action),
	Retry(R.string.retry_action),
}

data class Screen(
	val title: Int,
	val body: Int,
	val detail: String? = null,
	val notes: String? = null,
	val progress: Float? = null,
	val isIndeterminate: Boolean = false,
	val isFailure: Boolean = false,
	val lit: Float = 0f,
	val primary: ScreenAction? = null,
	val secondary: ScreenAction? = null,
)

fun screenFor(context: Context, state: LauncherState, canNotify: Boolean): Screen = when (state) {
	LauncherState.Checking -> Screen(R.string.checking_title, R.string.checking_body, isIndeterminate = true)
	is LauncherState.Available -> availableScreen(context, state)
	is LauncherState.Downloading -> {
		val share = state.done.toFloat() / state.total
		Screen(
			R.string.downloading_title,
			R.string.downloading_body,
			detail = context.getString(R.string.downloading_detail, size(context, state.done), size(context, state.total)),
			progress = share,
			lit = share,
			secondary = ScreenAction.Stop,
		)
	}
	LauncherState.Verifying -> Screen(R.string.verifying_title, R.string.verifying_body, isIndeterminate = true, lit = 1f)
	is LauncherState.NeedsPermission -> Screen(
		R.string.permission_title,
		R.string.permission_body,
		detail = context.getString(R.string.permission_detail),
		lit = 1f,
		primary = ScreenAction.Permission,
	)
	LauncherState.Installing -> Screen(R.string.installing_title, R.string.installing_body, isIndeterminate = true, lit = 1f)
	LauncherState.Confirming -> Screen(R.string.confirm_title, R.string.confirm_body, lit = 1f, primary = ScreenAction.Confirm, secondary = ScreenAction.Stop)
	is LauncherState.Ready -> Screen(
		R.string.ready_title,
		R.string.ready_body,
		detail = context.getString(R.string.ready_detail, state.versionName),
		lit = 1f,
		primary = ScreenAction.Open,
		secondary = ScreenAction.Notify.takeUnless { canNotify },
	)
	LauncherState.Managed -> Screen(R.string.managed_title, R.string.managed_body, lit = 1f, primary = ScreenAction.Open)
	LauncherState.Unsupported -> Screen(R.string.unsupported_title, R.string.unsupported_body)
	is LauncherState.Failed -> failureScreen(state)
}

private fun availableScreen(context: Context, state: LauncherState.Available): Screen {
	val plan = state.plan
	val isLauncher = plan.release.packageName == context.packageName
	val isTablet = context.resources.configuration.smallestScreenWidthDp >= 600
	val language = context.resources.configuration.locales[0].language
	return Screen(
		title = when {
			!plan.isUpdate -> if (isTablet) R.string.install_title_tablet else R.string.install_title
			plan.release.required -> R.string.required_title
			isLauncher -> R.string.launcher_update_title
			else -> R.string.update_title
		},
		body = when {
			!plan.isUpdate -> R.string.install_body
			plan.release.required -> R.string.required_body
			isLauncher -> R.string.launcher_update_body
			else -> R.string.update_body
		},
		detail = versionDetail(context, plan.release),
		notes = plan.release.notesFor(language).takeIf { plan.isUpdate && !isLauncher },
		primary = if (plan.isUpdate) ScreenAction.Update else ScreenAction.Install,
		secondary = ScreenAction.Skip.takeIf { plan.canOpenInstalled },
	)
}

private fun failureScreen(state: LauncherState.Failed): Screen {
	val (title, body) = when (state.reason) {
		FailureReason.Offline -> R.string.failed_offline_title to R.string.failed_offline_body
		FailureReason.Server -> R.string.failed_server_title to R.string.failed_server_body
		FailureReason.Untrusted, FailureReason.WrongSigner -> R.string.failed_untrusted_title to R.string.failed_untrusted_body
		FailureReason.Expired -> R.string.failed_expired_title to R.string.failed_expired_body
		FailureReason.Unsupported -> R.string.failed_unsupported_title to R.string.failed_unsupported_body
		FailureReason.Corrupted -> R.string.failed_corrupted_title to R.string.failed_corrupted_body
		FailureReason.Storage -> R.string.failed_storage_title to R.string.failed_storage_body
		FailureReason.Conflict -> R.string.failed_conflict_title to R.string.failed_conflict_body
		FailureReason.InstallBlocked -> R.string.failed_blocked_title to R.string.failed_blocked_body
		FailureReason.NotConfigured -> R.string.failed_configuration_title to R.string.failed_configuration_body
	}
	return Screen(
		title,
		body,
		isFailure = true,
		primary = ScreenAction.Retry,
		secondary = ScreenAction.Open.takeIf { state.canOpen },
	)
}

private fun versionDetail(context: Context, release: Release) =
	context.getString(R.string.release_detail, release.versionName, size(context, release.size))

private fun size(context: Context, bytes: Long) = Formatter.formatShortFileSize(context, bytes)
