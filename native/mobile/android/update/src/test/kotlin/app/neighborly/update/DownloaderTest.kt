package app.neighborly.update

import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import java.io.File
import java.net.InetAddress
import java.net.InetSocketAddress
import java.security.MessageDigest
import kotlin.random.Random
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class DownloaderTest {
	@get:Rule
	val folder = TemporaryFolder()

	private val content = Random(4).nextBytes(400_000)
	private val ranges = mutableListOf<String?>()
	private var respond: (HttpExchange) -> Unit = {}
	private lateinit var server: HttpServer
	private lateinit var downloader: Downloader

	@Before
	fun start() {
		server = HttpServer.create(InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0)
		server.createContext("/") { exchange ->
			ranges += exchange.requestHeaders.getFirst("Range")
			exchange.use { respond(it) }
		}
		server.start()
		downloader = Downloader(folder.root, pause = {})
	}

	@After
	fun stop() = server.stop(0)

	private fun release(size: Long = content.size.toLong()): Release {
		val hash = MessageDigest.getInstance("SHA-256").digest(content).joinToString("") { "%02x".format(it) }
		return Release("app", 1, "1", 26, size, hash, "http://127.0.0.1:${server.address.port}/a.apk", false, emptyMap())
	}

	private fun send(exchange: HttpExchange, status: Int, bytes: ByteArray, declared: Int = bytes.size) {
		exchange.sendResponseHeaders(status, declared.toLong())
		exchange.responseBody.write(bytes)
		exchange.responseBody.flush()
	}

	private fun sendRange(exchange: HttpExchange) {
		val start = exchange.requestHeaders.getFirst("Range")?.removePrefix("bytes=")?.removeSuffix("-")?.toInt() ?: 0
		if (start == 0) return send(exchange, 200, content)
		exchange.responseHeaders.add("Content-Range", "bytes $start-${content.size - 1}/${content.size}")
		send(exchange, 206, content.copyOfRange(start, content.size))
	}

	@Test
	fun downloadsAndReportsProgress() {
		respond = ::sendRange
		val progress = mutableListOf<Long>()
		val file = downloader.download(release()) { progress += it }
		assertArrayEquals(content, file.readBytes())
		assertEquals(0L, progress.first())
		assertEquals(content.size.toLong(), progress.last())
		assertEquals(progress.sorted(), progress)
	}

	@Test
	fun continuesInterruptedDownload() {
		File(folder.root, "${release().sha256}.part").writeBytes(content.copyOf(150_000))
		respond = ::sendRange
		assertArrayEquals(content, downloader.download(release()) {}.readBytes())
		assertEquals(listOf<String?>("bytes=150000-"), ranges)
	}

	@Test
	fun retriesAfterDroppedConnection() {
		respond = { exchange ->
			if (ranges.size == 1) send(exchange, 200, content.copyOf(100_000), content.size) else sendRange(exchange)
		}
		assertArrayEquals(content, downloader.download(release()) {}.readBytes())
		assertTrue(ranges.last().orEmpty().startsWith("bytes="))
	}

	@Test
	fun restartsWhenServerIgnoresRange() {
		File(folder.root, "${release().sha256}.part").writeBytes(ByteArray(1000))
		respond = { send(it, 200, content) }
		assertArrayEquals(content, downloader.download(release()) {}.readBytes())
	}

	@Test
	fun deletesCorruptedFile() {
		respond = { send(it, 200, ByteArray(content.size)) }
		val failure = assertThrows(UpdateFailure::class.java) { downloader.download(release()) {} }
		assertEquals(FailureReason.Corrupted, failure.reason)
		assertTrue(folder.root.listFiles().orEmpty().isEmpty())
	}

	@Test
	fun stopsOversizedResponse() {
		respond = { send(it, 200, content) }
		val failure = assertThrows(UpdateFailure::class.java) { downloader.download(release(size = 1000)) {} }
		assertEquals(FailureReason.Corrupted, failure.reason)
	}

	@Test
	fun givesUpAfterRepeatedServerErrors() {
		respond = { send(it, 503, ByteArray(1)) }
		val failure = assertThrows(UpdateFailure::class.java) { downloader.download(release()) {} }
		assertEquals(FailureReason.Server, failure.reason)
		assertEquals(4, ranges.size)
	}

	@Test
	fun reusesVerifiedFileAndRemovesOldOnes() {
		File(folder.root, "old.apk").writeText("old")
		respond = ::sendRange
		downloader.download(release()) {}
		downloader.download(release()) {}
		assertEquals(1, ranges.size)
		assertFalse(File(folder.root, "old.apk").exists())
	}

	@Test
	fun boundsManifestSize() {
		respond = { send(it, 200, content) }
		val url = release().url
		assertEquals(content.size, downloader.fetch(url, content.size).size)
		assertThrows(UpdateFailure::class.java) { downloader.fetch(url, 1000) }
	}
}
