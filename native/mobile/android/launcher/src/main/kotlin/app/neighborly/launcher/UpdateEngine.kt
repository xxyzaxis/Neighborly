package app.neighborly.launcher

import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import app.neighborly.update.Downloader
import app.neighborly.update.FailureReason
import app.neighborly.update.Manifest
import app.neighborly.update.ManifestReader
import app.neighborly.update.Release
import app.neighborly.update.UpdateFailure
import app.neighborly.update.UpdatePlan
import app.neighborly.update.planUpdate
import java.io.File
import java.util.Base64
import java.util.concurrent.Executors

class UpdateEngine(private val context: Context) {
	private val main = Handler(Looper.getMainLooper())
	private val worker = Executors.newSingleThreadExecutor()
	private val packages = Packages(context)
	private val downloader = Downloader(File(context.filesDir, "downloads"))
	private val preferences = context.getSharedPreferences("updates", Context.MODE_PRIVATE)
	private val reader = ManifestReader(
		publicKeys = BuildConfig.MANIFEST_KEYS.split(',').filter(String::isNotBlank).map { Base64.getDecoder().decode(it.trim()) },
		appPackage = BuildConfig.APP_PACKAGE,
		launcherPackage = context.packageName,
		allowPlainHttp = BuildConfig.DEBUG,
	)

	@Volatile
	private var isCancelled = false
	private var isWorking = false
	private var confirmation: Intent? = null
	private var checkedAt = 0L

	@Volatile
	private var session = -1

	var state: LauncherState = LauncherState.Checking
		private set

	var onState: ((LauncherState) -> Unit)? = null
	var onConfirmation: ((Intent) -> Unit)? = null

	fun checkIfStale(isFreshStart: Boolean) {
		val wasRefused = (state as? LauncherState.Failed)?.reason.let { it == FailureReason.InstallBlocked || it == FailureReason.Conflict }
		val isRecent = SystemClock.elapsedRealtime() - checkedAt < 60_000
		if (state.isBusy && state != LauncherState.Checking) return
		if (state is LauncherState.NeedsPermission) return
		if (isFreshStart || state == LauncherState.Checking || (!wasRefused && !isRecent)) check()
	}

	fun check() {
		if (isWorking) return
		checkedAt = SystemClock.elapsedRealtime()
		show(LauncherState.Checking)
		run { stateFor(plan()) }
	}

	fun install(release: Release) {
		if (isWorking) return
		isCancelled = false
		show(LauncherState.Downloading(0, release.size))
		run {
			var shown = 0L
			val file = downloader.download(release, { isCancelled }) { done ->
				if (done == release.size || done < shown || done - shown > release.size / 200) {
					shown = done
					main.post { show(LauncherState.Downloading(done, release.size)) }
				}
			}
			main.post { show(LauncherState.Verifying) }
			packages.requireTrusted(file, release)
			if (!context.packageManager.canRequestPackageInstalls()) {
				LauncherState.NeedsPermission(release)
			} else {
				main.post { show(LauncherState.Installing) }
				PackageSessions(context).install(file, release) { session = it }
				null
			}
		}
	}

	fun cancel() {
		if (state == LauncherState.Confirming) {
			session = -1
			confirmation = null
			check()
		} else {
			isCancelled = true
		}
	}

	fun continueAfterPermission() {
		val waiting = state as? LauncherState.NeedsPermission ?: return
		if (context.packageManager.canRequestPackageInstalls()) install(waiting.release)
	}

	fun requestConfirmation(intent: Intent) {
		confirmation = intent
		show(LauncherState.Confirming)
		onConfirmation?.invoke(intent)
	}

	fun confirmAgain() {
		confirmation?.let { onConfirmation?.invoke(it) }
	}

	fun installationFinished() {
		confirmation = null
		UpdateNotifier.clear(context)
		File(context.filesDir, "downloads").deleteRecursively()
		packages.installedApp()?.let { show(LauncherState.Ready(it.versionName)) }
	}

	fun installationFailed(identifier: Int, reason: FailureReason) {
		if (identifier != session) return
		session = -1
		confirmation = null
		show(LauncherState.Failed(reason, canOpen()))
	}

	fun launchIntent(): Intent? = packages.launchIntent()

	fun plan(): UpdatePlan = planUpdate(fetchManifest(), packages.installedApp(), BuildConfig.VERSION_CODE.toLong(), Build.VERSION.SDK_INT)

	private fun canOpen() = packages.launchIntent() != null

	private fun fetchManifest(): Manifest {
		val url = BuildConfig.MANIFEST_URL
		val now = System.currentTimeMillis() / 1000
		val manifest = reader.read(downloader.fetch(url, 64 * 1024), url, now, preferences.getLong("issuedAt", 0))
		preferences.edit().putLong("issuedAt", manifest.issuedAt).apply()
		return manifest
	}

	private fun stateFor(plan: UpdatePlan): LauncherState = when (plan) {
		is UpdatePlan.Install -> LauncherState.Available(plan)
		is UpdatePlan.Unsupported -> LauncherState.Unsupported
		UpdatePlan.ManagedElsewhere -> LauncherState.Managed
		UpdatePlan.Current -> LauncherState.Ready(packages.installedApp()?.versionName.orEmpty())
	}

	private fun run(work: () -> LauncherState?) {
		isWorking = true
		worker.execute {
			val result = try {
				work()
			} catch (failure: UpdateFailure) {
				LauncherState.Failed(failure.reason, canOpen())
			}
			main.post {
				isWorking = false
				if (isCancelled && result is LauncherState.Failed) {
					isCancelled = false
					check()
				} else {
					result?.let(::show)
				}
			}
		}
	}

	private fun show(next: LauncherState) {
		state = next
		onState?.invoke(next)
	}
}
