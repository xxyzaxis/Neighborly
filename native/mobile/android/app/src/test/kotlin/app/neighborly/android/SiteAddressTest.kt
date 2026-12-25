package app.neighborly.android

import android.net.Uri
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class SiteAddressTest {
	private val address = SiteAddress("https://neighborly.example")

	private fun link(text: String) = address.fromLink(Uri.parse(text))

	private fun isInternal(text: String) = address.isInternal(Uri.parse(text))

	@Test
	fun acceptsOnlyOurOrigin() {
		assertTrue(isInternal("https://neighborly.example/home"))
		assertTrue(isInternal("https://NEIGHBORLY.example"))
		assertFalse(isInternal("http://neighborly.example/home"))
		assertFalse(isInternal("https://neighborly.example.evil.test/"))
		assertFalse(isInternal("https://neighborly.example:8443/"))
		assertFalse(isInternal("https://neighborly.example@evil.test/"))
		assertFalse(isInternal("https://user@neighborly.example/"))
		assertFalse(isInternal("javascript:alert(1)"))
	}

	@Test
	fun mapsLinksToSite() {
		assertEquals("https://neighborly.example/c/oak?tab=events#top", link("https://neighborly.example/c/oak?tab=events#top"))
		assertEquals("https://neighborly.example/c/oak?tab=events", link("neighborly://c/oak?tab=events"))
		assertEquals("https://neighborly.example/messages/12", link("neighborly:///messages/12"))
		assertEquals("https://neighborly.example/", link("neighborly://"))
	}

	@Test
	fun linksCannotLeaveSite() {
		assertNull(link("https://evil.test/home"))
		assertNull(link("file:///etc/hosts"))
		assertEquals("https://neighborly.example/evil.test/a", link("neighborly:////evil.test/a"))
		assertEquals("https://neighborly.example/evil.test/a", link("https://neighborly.example//evil.test/a"))
	}

	@Test
	fun buildsShareAddress() {
		assertEquals("https://neighborly.example/share?title=Lamp&text=Free%20to%20a%20good%20home&files=2", address.forShare("Lamp", "Free to a good home", 2))
		assertEquals("https://neighborly.example/share", address.forShare(" ", null, 0))
	}

	@Test
	fun limitsOutsideLinks() {
		assertTrue(address.isExternalAllowed(Uri.parse("mailto:a@b.test")))
		assertFalse(address.isExternalAllowed(Uri.parse("intent://scan#Intent;end")))
		assertFalse(address.isExternalAllowed(Uri.parse("javascript:alert(1)")))
	}
}
