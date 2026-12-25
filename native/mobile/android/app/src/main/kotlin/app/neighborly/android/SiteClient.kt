package app.neighborly.android

import android.net.Uri
import android.net.http.SslError
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient

enum class Problem(val title: Int, val body: Int) {
	Offline(R.string.offline_title, R.string.offline_body),
	Unavailable(R.string.unavailable_title, R.string.unavailable_body),
	Insecure(R.string.insecure_title, R.string.insecure_body),
}

class SiteClient(private val address: SiteAddress, private val host: Host) : WebViewClient() {
	interface Host {
		fun openOutside(address: Uri)
		fun historyChanged()
		fun showProblem(problem: Problem, failedAddress: String)
		fun showSite()
		fun rebuild()
	}

	private var hasFailed = false

	override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
		if (address.isInternal(request.url)) return false
		if (!request.isForMainFrame) return request.url.scheme != "https"
		host.openOutside(request.url)
		return true
	}

	override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) {
		hasFailed = false
	}

	override fun onPageCommitVisible(view: WebView, url: String) {
		if (!hasFailed) host.showSite()
	}

	override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) = host.historyChanged()

	override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
		if (!request.isForMainFrame) return
		val isInsecure = error.errorCode == ERROR_FAILED_SSL_HANDSHAKE
		val isOffline = error.errorCode in setOf(ERROR_HOST_LOOKUP, ERROR_CONNECT, ERROR_TIMEOUT, ERROR_IO, ERROR_UNKNOWN)
		fail(if (isInsecure) Problem.Insecure else if (isOffline) Problem.Offline else Problem.Unavailable, request.url.toString())
	}

	override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
		if (request.isForMainFrame && response.statusCode in 502..504) fail(Problem.Unavailable, request.url.toString())
	}

	override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
		handler.cancel()
		if (address.isInternal(Uri.parse(error.url)) && error.url == view.url) fail(Problem.Insecure, error.url)
	}

	override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
		host.rebuild()
		return true
	}

	private fun fail(problem: Problem, failedAddress: String) {
		hasFailed = true
		host.showProblem(problem, failedAddress)
	}
}
