package app.neighborly.launcher

import android.Manifest
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.View
import android.view.WindowInsets
import android.view.WindowManager
import android.widget.Button
import android.widget.ProgressBar
import android.widget.TextView
import app.neighborly.brand.R as BrandR
import app.neighborly.brand.StreetView

class MainActivity : Activity() {
	private val engine by lazy { (application as LauncherApplication).engine }
	private val timer = Handler(Looper.getMainLooper())
	private var opensWhenReady = false

	override fun onCreate(savedInstanceState: Bundle?) {
		super.onCreate(savedInstanceState)
		setContentView(R.layout.activity_main)
		drawBehindBars()
		opensWhenReady = savedInstanceState == null && !intent.getBooleanExtra(STAY, false)
	}

	override fun onNewIntent(intent: Intent) {
		super.onNewIntent(intent)
		opensWhenReady = !intent.getBooleanExtra(STAY, false)
	}

	override fun onStart() {
		super.onStart()
		engine.onState = ::react
		engine.onConfirmation = ::startConfirmation
		engine.continueAfterPermission()
		engine.checkIfStale(opensWhenReady)
		react(engine.state)
		if (opensWhenReady && engine.launchIntent() != null) {
			timer.postDelayed({ if (engine.state == LauncherState.Checking) openApp() }, 2500)
		}
	}

	override fun onStop() {
		timer.removeCallbacksAndMessages(null)
		engine.onState = null
		engine.onConfirmation = null
		super.onStop()
	}

	private fun react(state: LauncherState) {
		val canOpenNow = state is LauncherState.Ready || state == LauncherState.Managed || (state is LauncherState.Failed && state.canOpen)
		if (opensWhenReady && canOpenNow) return openApp()
		if (state != LauncherState.Checking) opensWhenReady = false
		render(screenFor(this, state, canNotify()))
		val keepsAwake = state is LauncherState.Downloading || state == LauncherState.Installing
		if (keepsAwake) {
			window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
		} else {
			window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
		}
	}

	internal fun render(screen: Screen) {
		val isOpening = opensWhenReady && engine.launchIntent() != null
		val title = findViewById<TextView>(R.id.title)
		title.updateText(getString(if (isOpening) R.string.opening_title else screen.title))
		title.setTextColor(getColor(if (screen.isFailure) BrandR.color.danger else BrandR.color.ink))
		findViewById<TextView>(R.id.body).updateText(getString(screen.body))
		findViewById<TextView>(R.id.notes).updateText(screen.notes)
		findViewById<TextView>(R.id.detail).updateText(screen.detail)
		findViewById<StreetView>(R.id.street).lit = screen.lit
		val progress = findViewById<ProgressBar>(R.id.progress)
		progress.visibility = if (screen.progress != null) View.VISIBLE else View.GONE
		screen.progress?.let { progress.progress = (it * progress.max).toInt() }
		findViewById<View>(R.id.waiting).visibility = if (screen.isIndeterminate) View.VISIBLE else View.GONE
		bind(findViewById(R.id.primary), screen.primary)
		bind(findViewById(R.id.secondary), screen.secondary)
	}

	private fun bind(button: Button, action: ScreenAction?) {
		button.visibility = if (action == null) View.GONE else View.VISIBLE
		if (action == null) return
		button.updateText(getString(action.label))
		button.setOnClickListener { perform(action) }
	}

	private fun perform(action: ScreenAction) {
		when (action) {
			ScreenAction.Install, ScreenAction.Update ->
				(engine.state as? LauncherState.Available)?.let { engine.install(it.plan.release) }
			ScreenAction.Open, ScreenAction.Skip -> openApp()
			ScreenAction.Stop -> engine.cancel()
			ScreenAction.Permission -> openInstallSettings()
			ScreenAction.Confirm -> engine.confirmAgain()
			ScreenAction.Notify -> if (Build.VERSION.SDK_INT >= 33) requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
			ScreenAction.Retry -> engine.check()
		}
	}

	override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
		super.onRequestPermissionsResult(requestCode, permissions, grantResults)
		react(engine.state)
	}

	private fun canNotify() =
		Build.VERSION.SDK_INT < 33 || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

	private fun openInstallSettings() {
		val address = Uri.fromParts("package", packageName, null)
		try {
			startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, address))
		} catch (_: ActivityNotFoundException) {
			startActivity(Intent(Settings.ACTION_SECURITY_SETTINGS))
		}
	}

	private fun startConfirmation(confirmation: Intent) = startActivity(confirmation)

	private fun openApp() {
		val app = engine.launchIntent() ?: return
		opensWhenReady = false
		startActivity(app)
		finish()
	}

	@Suppress("DEPRECATION")
	private fun drawBehindBars() {
		if (Build.VERSION.SDK_INT >= 30) {
			window.setDecorFitsSystemWindows(false)
		} else {
			window.decorView.systemUiVisibility = window.decorView.systemUiVisibility or
				View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
				View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or
				View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
		}
		findViewById<View>(R.id.root).setOnApplyWindowInsetsListener { view, insets ->
			if (Build.VERSION.SDK_INT >= 30) {
				val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
				view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
			} else {
				view.setPadding(
					insets.systemWindowInsetLeft,
					insets.systemWindowInsetTop,
					insets.systemWindowInsetRight,
					insets.systemWindowInsetBottom,
				)
			}
			insets
		}
	}

	private fun TextView.updateText(value: String?) {
		visibility = if (value == null) View.GONE else View.VISIBLE
		if (value != null && text.toString() != value) text = value
	}

	companion object {
		const val STAY = "stay"
	}
}
