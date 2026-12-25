package app.neighborly.android

import android.net.Uri
import androidx.core.net.toUri

class SiteAddress(private val origin: String) {
	private val site = origin.toUri()

	val home: String = "$origin/home"

	fun isInternal(address: Uri): Boolean =
		address.scheme == site.scheme && address.host.equals(site.host, ignoreCase = true) && address.port == site.port && address.userInfo == null

	fun fromLink(link: Uri): String? = when (link.scheme) {
		"neighborly" -> {
			val path = listOfNotNull(link.encodedAuthority?.takeIf(String::isNotEmpty), link.encodedPath?.trim('/')?.takeIf(String::isNotEmpty)).joinToString("/")
			onSite(path, link)
		}
		"https", site.scheme -> if (isInternal(link)) onSite(link.encodedPath.orEmpty().trimStart('/'), link) else null
		else -> null
	}

	fun forShare(title: String?, text: String?, fileCount: Int): String {
		val address = site.buildUpon().path("/share")
		title?.takeIf(String::isNotBlank)?.let { address.appendQueryParameter("title", it.take(200)) }
		text?.takeIf(String::isNotBlank)?.let { address.appendQueryParameter("text", it.take(4000)) }
		if (fileCount > 0) address.appendQueryParameter("files", fileCount.toString())
		return address.build().toString()
	}

	fun isExternalAllowed(address: Uri): Boolean = address.scheme in setOf("https", "http", "mailto", "tel", "sms", "geo")

	private fun onSite(path: String, link: Uri): String = buildString {
		append(origin).append('/').append(path)
		link.encodedQuery?.let { append('?').append(it) }
		link.encodedFragment?.let { append('#').append(it) }
	}
}
