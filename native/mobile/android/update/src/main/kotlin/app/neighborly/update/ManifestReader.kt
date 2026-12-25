package app.neighborly.update

import java.net.URI
import java.util.Base64
import org.bouncycastle.math.ec.rfc8032.Ed25519
import org.json.JSONException
import org.json.JSONObject

class ManifestReader(
	private val publicKeys: List<ByteArray>,
	private val appPackage: String,
	private val launcherPackage: String,
	private val allowPlainHttp: Boolean = false,
) {
	fun read(envelope: ByteArray, manifestUrl: String, nowSeconds: Long, latestIssuedAt: Long): Manifest {
		if (publicKeys.isEmpty()) throw UpdateFailure(FailureReason.NotConfigured)
		val manifest = try {
			parse(JSONObject(openSigned(envelope).toString(Charsets.UTF_8)), manifestUrl)
		} catch (error: JSONException) {
			throw UpdateFailure(FailureReason.Untrusted, error)
		} catch (error: IllegalArgumentException) {
			throw UpdateFailure(FailureReason.Untrusted, error)
		}
		if (manifest.expiresAt <= nowSeconds) throw UpdateFailure(FailureReason.Expired)
		if (manifest.issuedAt < latestIssuedAt) throw UpdateFailure(FailureReason.Untrusted)
		return manifest
	}

	private fun openSigned(envelope: ByteArray): ByteArray {
		val end = envelope.indexOf('\n'.code.toByte())
		if (envelope.size > MAXIMUM_SIZE || end !in 1..256) throw UpdateFailure(FailureReason.Untrusted)
		val header = envelope.copyOf(end).toString(Charsets.US_ASCII)
		if (!header.startsWith(PREFIX)) throw UpdateFailure(FailureReason.Untrusted)
		val signature = Base64.getDecoder().decode(header.removePrefix(PREFIX))
		val body = envelope.copyOfRange(end + 1, envelope.size)
		val isSigned = signature.size == Ed25519.SIGNATURE_SIZE && publicKeys.any { key ->
			key.size == Ed25519.PUBLIC_KEY_SIZE && Ed25519.verify(signature, 0, key, 0, body, 0, body.size)
		}
		if (!isSigned) throw UpdateFailure(FailureReason.Untrusted)
		return body
	}

	private fun parse(root: JSONObject, manifestUrl: String): Manifest {
		if (root.getInt("Format") != 1) throw UpdateFailure(FailureReason.Unsupported)
		require(root.getString("Product") == "neighborly-android")
		return Manifest(
			issuedAt = root.getLong("IssuedAt"),
			expiresAt = root.getLong("ExpiresAt"),
			app = parseRelease(root.getJSONObject("App"), appPackage, manifestUrl),
			launcher = root.optJSONObject("Launcher")?.let { parseRelease(it, launcherPackage, manifestUrl) },
		)
	}

	private fun parseRelease(node: JSONObject, expectedPackage: String, manifestUrl: String): Release {
		val url = URI(manifestUrl).resolve(node.getString("Url"))
		require(url.scheme == "https" || (allowPlainHttp && url.scheme == "http"))
		val notes = node.optJSONObject("Notes")
		val release = Release(
			packageName = node.getString("Package"),
			versionCode = node.getLong("VersionCode"),
			versionName = node.getString("Version"),
			minimumSdk = node.getInt("MinimumSdk"),
			size = node.getLong("Size"),
			sha256 = node.getString("Sha256").lowercase(),
			url = url.toString(),
			required = node.optBoolean("Required", false),
			notes = notes?.keys()?.asSequence()?.associateWith { notes.getString(it) }.orEmpty(),
		)
		require(release.packageName == expectedPackage)
		require(release.versionCode > 0 && release.size in 1..MAXIMUM_PACKAGE_SIZE)
		require(release.sha256.matches(Regex("[0-9a-f]{64}")))
		return release
	}

	private companion object {
		const val PREFIX = "neighborly-signed-1 "
		const val MAXIMUM_SIZE = 64 * 1024
		const val MAXIMUM_PACKAGE_SIZE = 500L * 1024 * 1024
	}
}
