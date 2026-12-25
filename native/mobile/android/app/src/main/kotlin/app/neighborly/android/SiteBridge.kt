package app.neighborly.android

import android.graphics.Color
import android.webkit.WebView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONException
import org.json.JSONObject

class SiteBridge(private val host: Host) {
	interface Host {
		fun applyTheme(canvas: Int, isDark: Boolean)
		fun share(title: String, text: String)
		fun requestNotifications(answer: (Boolean) -> Unit)
	}

	fun attach(view: WebView, origin: String) {
		val rules = setOf(origin)
		if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
			WebViewCompat.addWebMessageListener(view, "NeighborlyNative", rules) { _, message, _, isMainFrame, reply ->
				if (isMainFrame) receive(message.data.orEmpty(), reply)
			}
		}
		if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
			val script = view.resources.openRawResource(R.raw.bridge).bufferedReader().use { it.readText() }
			WebViewCompat.addDocumentStartJavaScript(view, script, rules)
		}
	}

	private fun receive(data: String, reply: JavaScriptReplyProxy) {
		try {
			val message = JSONObject(data)
			when (message.getString("Type")) {
				"Theme" -> host.applyTheme(Color.parseColor(message.getString("Canvas")), message.getBoolean("IsDark"))
				"Share" -> {
					val parts = listOf(message.optString("Text"), message.optString("Url")).filter(String::isNotBlank)
					host.share(message.optString("Title"), parts.joinToString("\n"))
				}
				"RequestNotifications" -> host.requestNotifications { isGranted ->
					if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
						reply.postMessage(JSONObject().put("Type", "Notifications").put("IsGranted", isGranted).toString())
					}
				}
			}
		} catch (_: JSONException) {
			return
		} catch (_: IllegalArgumentException) {
			return
		}
	}
}
