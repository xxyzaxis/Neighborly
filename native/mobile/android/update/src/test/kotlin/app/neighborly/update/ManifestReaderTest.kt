package app.neighborly.update

import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.Signature
import java.util.Base64
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class ManifestReaderTest {
	private val keys: KeyPair = KeyPairGenerator.getInstance("Ed25519").generateKeyPair()
	private val now = 1_800_000_000L
	private val address = "https://downloads.example.com/android/stable.json"
	private val reader = ManifestReader(listOf(keys.rawPublicKey()), "app.neighborly.android", "app.neighborly.launcher")

	private fun manifest(change: (JSONObject) -> Unit = {}): ByteArray {
		val release = JSONObject()
			.put("Package", "app.neighborly.android")
			.put("VersionCode", 12)
			.put("Version", "1.2.0")
			.put("MinimumSdk", 26)
			.put("Size", 2048)
			.put("Sha256", "ab".repeat(32))
			.put("Url", "neighborly-12.apk")
			.put("Notes", JSONObject().put("en", "Faster feed.").put("sk", "Rýchlejší prehľad."))
		val root = JSONObject()
			.put("Format", 1)
			.put("Product", "neighborly-android")
			.put("IssuedAt", 7)
			.put("ExpiresAt", now + 1000)
			.put("App", release)
		change(root)
		return root.toString().toByteArray()
	}

	private fun sign(bytes: ByteArray, pair: KeyPair = keys): ByteArray {
		val signer = Signature.getInstance("Ed25519")
		signer.initSign(pair.private)
		signer.update(bytes)
		return "neighborly-signed-1 ${Base64.getEncoder().encodeToString(signer.sign())}\n".toByteArray() + bytes
	}

	private fun failure(envelope: ByteArray, latest: Long = 0): FailureReason =
		assertThrows(UpdateFailure::class.java) { reader.read(envelope, address, now, latest) }.reason

	@Test
	fun readsSignedManifest() {
		val result = reader.read(sign(manifest()), address, now, 7)
		assertEquals("https://downloads.example.com/android/neighborly-12.apk", result.app.url)
		assertEquals(12L, result.app.versionCode)
		assertEquals("Rýchlejší prehľad.", result.app.notesFor("sk"))
		assertEquals("Faster feed.", result.app.notesFor("de"))
	}

	@Test
	fun acceptsAnyTrustedKey() {
		val next = KeyPairGenerator.getInstance("Ed25519").generateKeyPair()
		val rotating = ManifestReader(listOf(keys.rawPublicKey(), next.rawPublicKey()), "app.neighborly.android", "app.neighborly.launcher")
		assertEquals(7L, rotating.read(sign(manifest(), next), address, now, 0).issuedAt)
	}

	@Test
	fun rejectsChangedBytesAndForeignKeys() {
		val bytes = manifest()
		assertEquals(FailureReason.Untrusted, failure(sign(bytes) + ' '.code.toByte()))
		assertEquals(FailureReason.Untrusted, failure(sign(bytes, KeyPairGenerator.getInstance("Ed25519").generateKeyPair())))
		assertEquals(FailureReason.Untrusted, failure("neighborly-signed-1 not base64!\n".toByteArray() + bytes))
		assertEquals(FailureReason.Untrusted, failure("neighborly-signed-1 \n".toByteArray() + bytes))
		assertEquals(FailureReason.Untrusted, failure(bytes))
		assertEquals(FailureReason.Untrusted, failure(ByteArray(0)))
	}

	@Test
	fun rejectsExpiredAndReplayedManifests() {
		assertEquals(FailureReason.Expired, failure(sign(manifest { it.put("ExpiresAt", now - 1) })))
		assertEquals(FailureReason.Untrusted, failure(sign(manifest()), latest = 8))
	}

	@Test
	fun rejectsSignedButInvalidContent() {
		assertEquals(FailureReason.Untrusted, failure(sign(manifest { it.put("Product", "neighborly-desktop") })))
		assertEquals(FailureReason.Unsupported, failure(sign(manifest { it.put("Format", 2) })))
		assertEquals(FailureReason.Untrusted, failure(sign(manifest { it.getJSONObject("App").put("Package", "com.example.other") })))
		assertEquals(FailureReason.Untrusted, failure(sign(manifest { it.getJSONObject("App").put("Url", "http://example.com/a.apk") })))
		assertEquals(FailureReason.Untrusted, failure(sign(manifest { it.getJSONObject("App").put("Sha256", "../../etc") })))
		assertEquals(FailureReason.Untrusted, failure(sign(manifest { it.getJSONObject("App").put("Size", -1) })))
		assertEquals(FailureReason.Untrusted, failure(sign(manifest { it.remove("App") })))
		assertEquals(FailureReason.Untrusted, failure(sign("[]".toByteArray())))
	}

	@Test
	fun reportsMissingKeys() {
		val empty = ManifestReader(emptyList(), "a", "b")
		assertEquals(
			FailureReason.NotConfigured,
			assertThrows(UpdateFailure::class.java) { empty.read(manifest(), address, now, 0) }.reason,
		)
	}

	@Test
	fun readsManifestFromReleaseTool() {
		fun resource(name: String) = javaClass.getResourceAsStream("/$name")!!.readBytes()
		val key = Base64.getDecoder().decode(resource("manifest.key").toString(Charsets.UTF_8).trim())
		val released = ManifestReader(listOf(key), "app.neighborly.android", "app.neighborly.launcher")
			.read(resource("manifest.signed"), address, 0, 0)
		assertEquals("app.neighborly.launcher", released.launcher?.packageName)
	}
}

private fun KeyPair.rawPublicKey(): ByteArray = public.encoded.takeLast(32).toByteArray()
