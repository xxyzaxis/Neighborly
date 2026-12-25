package app.neighborly.android

import android.Manifest
import android.annotation.SuppressLint
import android.app.DownloadManager
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.net.ConnectivityManager
import android.net.Network
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.view.KeyEvent
import android.view.KeyboardShortcutGroup
import android.view.KeyboardShortcutInfo
import android.view.Menu
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.widget.FrameLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts.RequestMultiplePermissions
import androidx.activity.result.contract.ActivityResultContracts.RequestPermission
import androidx.core.content.IntentCompat
import androidx.core.net.toUri
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import app.neighborly.brand.R as BrandR

class MainActivity : ComponentActivity(), SiteClient.Host, SiteBridge.Host {
	private val address = SiteAddress(BuildConfig.ORIGIN)
	private val picker = FilePicker(this)
	private val back = object : OnBackPressedCallback(false) {
		override fun handleOnBackPressed() = goBack()
	}
	private val locationRequest = registerForActivityResult(RequestMultiplePermissions()) { result ->
		answerLocation(result.values.any { it })
	}
	private val notificationRequest = registerForActivityResult(RequestPermission()) { isGranted ->
		notificationAnswer?.invoke(isGranted)
		notificationAnswer = null
	}
	private val network = object : ConnectivityManager.NetworkCallback() {
		override fun onAvailable(network: Network) = runOnUiThread { if (problem == Problem.Offline) retry() }
	}

	private var site: WebView? = null
	private var problem: Problem? = null
	private var siteTheme: Pair<Int, Boolean>? = null
	private var failedAddress: String? = null
	private var locationAnswer: ((Boolean) -> Unit)? = null
	private var notificationAnswer: ((Boolean) -> Unit)? = null

	override fun onCreate(savedInstanceState: Bundle?) {
		super.onCreate(savedInstanceState)
		enableEdgeToEdge()
		if (Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false
		setContentView(R.layout.activity_main)
		applyInsets()
		onBackPressedDispatcher.addCallback(this, back)
		val view = createSite()
		if (savedInstanceState == null || view.restoreState(savedInstanceState) == null) view.loadUrl(startAddress(intent) ?: address.home)
	}

	override fun onNewIntent(intent: Intent) {
		super.onNewIntent(intent)
		setIntent(intent)
		startAddress(intent)?.let { site?.loadUrl(it) }
	}

	override fun onStart() {
		super.onStart()
		getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(network)
	}

	override fun onResume() {
		super.onResume()
		site?.onResume()
	}

	override fun onPause() {
		site?.onPause()
		CookieManager.getInstance().flush()
		super.onPause()
	}

	override fun onStop() {
		getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(network)
		super.onStop()
	}

	override fun onSaveInstanceState(outState: Bundle) {
		super.onSaveInstanceState(outState)
		site?.saveState(outState)
	}

	override fun onDestroy() {
		removeSite()
		super.onDestroy()
	}

	override fun onConfigurationChanged(newConfig: Configuration) {
		super.onConfigurationChanged(newConfig)
		problem?.let { showProblem(it, failedAddress ?: address.home) }
	}

	@SuppressLint("SetJavaScriptEnabled")
	private fun createSite(): WebView {
		val view = WebView(this)
		view.contentDescription = getString(R.string.web_content)
		view.setBackgroundColor(getColor(BrandR.color.canvas))
		view.settings.apply {
			javaScriptEnabled = true
			domStorageEnabled = true
			allowFileAccess = false
			allowContentAccess = false
			mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
			safeBrowsingEnabled = true
			userAgentString = "$userAgentString NeighborlyApp/${BuildConfig.VERSION_NAME} (${BuildConfig.MARKER})"
		}
		CookieManager.getInstance().setAcceptThirdPartyCookies(view, false)
		view.webViewClient = SiteClient(address, this)
		view.webChromeClient = Chrome()
		view.setDownloadListener { url, _, disposition, type, _ -> download(url, disposition, type) }
		SiteBridge(this).attach(view, BuildConfig.ORIGIN)
		findViewById<FrameLayout>(R.id.site).addView(view)
		site = view
		return view
	}

	private fun removeSite() {
		val view = site ?: return
		site = null
		findViewById<FrameLayout>(R.id.site).removeView(view)
		view.destroy()
	}

	private fun startAddress(intent: Intent): String? = when (intent.action) {
		Intent.ACTION_VIEW -> intent.data?.let(address::fromLink)
		Intent.ACTION_SEND, Intent.ACTION_SEND_MULTIPLE -> {
			val single = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java)
			val several = if (intent.action == Intent.ACTION_SEND_MULTIPLE) {
				IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
			} else {
				listOfNotNull(single)
			}
			picker.shared = several.filter(picker::isForeign).take(10)
			address.forShare(
				intent.getStringExtra(Intent.EXTRA_SUBJECT),
				intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString(),
				picker.shared.size,
			)
		}
		else -> null
	}

	private fun applyInsets() {
		ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.root)) { root, insets ->
			val space = insets.getInsets(
				WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime(),
			)
			root.setPadding(space.left, space.top, space.right, space.bottom)
			WindowInsetsCompat.CONSUMED
		}
	}

	private fun goBack() {
		if (site?.canGoBack() == true) site?.goBack()
	}

	private fun retry() {
		val target = failedAddress ?: address.home
		if (site?.url == target) site?.reload() else site?.loadUrl(target)
	}

	override fun historyChanged() {
		back.isEnabled = site?.canGoBack() == true
		if (picker.shared.isNotEmpty() && site?.url?.toUri()?.path != "/share") picker.shared = emptyList()
	}

	override fun showProblem(problem: Problem, failedAddress: String) {
		this.problem = problem
		this.failedAddress = failedAddress
		paint(getColor(BrandR.color.canvas), resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES)
		val container = findViewById<ViewGroup>(R.id.problem)
		container.removeAllViews()
		layoutInflater.inflate(R.layout.problem, container)
		findViewById<View>(R.id.retry).setOnClickListener { retry() }
		findViewById<View>(R.id.go_back).setOnClickListener { goBack() }
		findViewById<TextView>(R.id.problem_title).setText(problem.title)
		findViewById<TextView>(R.id.problem_body).setText(problem.body)
		findViewById<View>(R.id.go_back).visibility = if (site?.canGoBack() == true) View.VISIBLE else View.GONE
		findViewById<View>(R.id.site).visibility = View.INVISIBLE
	}

	override fun showSite() {
		problem = null
		failedAddress = null
		findViewById<ViewGroup>(R.id.problem).removeAllViews()
		siteTheme?.let { (canvas, isDark) -> paint(canvas, isDark) }
		findViewById<View>(R.id.site).visibility = View.VISIBLE
	}

	override fun rebuild() {
		val current = site?.url?.toUri()?.let(address::fromLink)
		removeSite()
		createSite().loadUrl(current ?: address.home)
	}

	override fun openOutside(address: Uri) {
		if (!this.address.isExternalAllowed(address)) return
		try {
			startActivity(Intent(Intent.ACTION_VIEW, address).addCategory(Intent.CATEGORY_BROWSABLE))
		} catch (_: ActivityNotFoundException) {
			Toast.makeText(this, R.string.no_app, Toast.LENGTH_LONG).show()
		}
	}

	override fun applyTheme(canvas: Int, isDark: Boolean) {
		siteTheme = canvas to isDark
		if (problem == null) paint(canvas, isDark)
	}

	private fun paint(canvas: Int, isDark: Boolean) {
		findViewById<View>(R.id.root).setBackgroundColor(canvas)
		site?.setBackgroundColor(canvas)
		WindowCompat.getInsetsController(window, window.decorView).apply {
			isAppearanceLightStatusBars = !isDark
			isAppearanceLightNavigationBars = !isDark
		}
	}

	override fun share(title: String, text: String) {
		val intent = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text).putExtra(Intent.EXTRA_TITLE, title)
		startActivity(Intent.createChooser(intent, null))
	}

	override fun requestNotifications(answer: (Boolean) -> Unit) {
		if (Build.VERSION.SDK_INT < 33 || Notifier.isAllowed(this)) return answer(true)
		notificationAnswer = answer
		notificationRequest.launch(Manifest.permission.POST_NOTIFICATIONS)
	}

	private fun answerLocation(isGranted: Boolean) {
		locationAnswer?.invoke(isGranted)
		locationAnswer = null
	}

	private fun download(url: String, disposition: String?, type: String?) {
		val target = url.toUri()
		if (target.scheme != "https" || !address.isInternal(target)) {
			if (target.scheme == "https") openOutside(target) else Toast.makeText(this, R.string.download_failed, Toast.LENGTH_LONG).show()
			return
		}
		val name = URLUtil.guessFileName(url, disposition, type)
		val request = DownloadManager.Request(target)
			.setTitle(name)
			.setMimeType(type)
			.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
		CookieManager.getInstance().getCookie(url)?.let { request.addRequestHeader("Cookie", it) }
		if (Build.VERSION.SDK_INT >= 29) {
			request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
		} else {
			request.setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, name)
		}
		getSystemService(DownloadManager::class.java).enqueue(request)
		Toast.makeText(this, R.string.download_started, Toast.LENGTH_LONG).show()
	}

	@SuppressLint("RestrictedApi")
	override fun dispatchKeyEvent(event: KeyEvent): Boolean {
		val isReload = event.keyCode == KeyEvent.KEYCODE_F5 || (event.isCtrlPressed && event.keyCode == KeyEvent.KEYCODE_R)
		if (event.action == KeyEvent.ACTION_DOWN && isReload) {
			if (problem != null) retry() else site?.reload()
			return true
		}
		if (event.action == KeyEvent.ACTION_DOWN && event.isAltPressed && event.keyCode == KeyEvent.KEYCODE_DPAD_LEFT) {
			goBack()
			return true
		}
		return super.dispatchKeyEvent(event)
	}

	override fun onProvideKeyboardShortcuts(data: MutableList<KeyboardShortcutGroup>, menu: Menu?, deviceId: Int) {
		super.onProvideKeyboardShortcuts(data, menu, deviceId)
		data += KeyboardShortcutGroup(
			getString(R.string.app_name),
			listOf(
				KeyboardShortcutInfo(getString(R.string.go_back), KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.META_ALT_ON),
				KeyboardShortcutInfo(getString(R.string.retry), KeyEvent.KEYCODE_R, KeyEvent.META_CTRL_ON),
			),
		)
	}

	private inner class Chrome : WebChromeClient() {
		override fun onProgressChanged(view: WebView, newProgress: Int) {
			val loading = findViewById<ProgressBar>(R.id.loading)
			loading.progress = newProgress
			loading.visibility = if (newProgress < 100 && problem == null) View.VISIBLE else View.GONE
		}

		override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, parameters: FileChooserParams): Boolean {
			picker.open(callback, parameters)
			return true
		}

		override fun onPermissionRequest(request: PermissionRequest) = request.deny()

		override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) {
			if (!address.isInternal(origin.toUri())) return callback.invoke(origin, false, false)
			val permissions = arrayOf(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION)
			if (permissions.any { checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }) return callback.invoke(origin, true, false)
			locationAnswer = { callback.invoke(origin, it, false) }
			locationRequest.launch(permissions)
		}
	}
}
