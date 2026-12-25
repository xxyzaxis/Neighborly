package app.neighborly.update

import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URI
import java.security.MessageDigest

class Downloader(
	private val directory: File,
	private val attempts: Int = 4,
	private val pause: (Long) -> Unit = Thread::sleep,
) {
	fun fetch(url: String, limit: Int): ByteArray = connected(url) { connection ->
		if (connection.responseCode != HttpURLConnection.HTTP_OK) throw UpdateFailure(FailureReason.Server)
		connection.inputStream.use { input ->
			val bytes = input.readAtMost(limit + 1)
			if (bytes.size > limit) throw UpdateFailure(FailureReason.Untrusted)
			bytes
		}
	}

	fun download(release: Release, isCancelled: () -> Boolean = { false }, onProgress: (Long) -> Unit): File {
		if (!directory.isDirectory && !directory.mkdirs()) throw UpdateFailure(FailureReason.Storage)
		val complete = File(directory, "${release.sha256}.apk")
		val partial = File(directory, "${release.sha256}.part")
		directory.listFiles()?.filter { it != complete && it != partial }?.forEach { it.delete() }
		if (complete.isFile && matches(complete, release)) {
			onProgress(release.size)
			return complete
		}
		complete.delete()
		if (directory.usableSpace < (release.size - partial.length()) + release.size + SPARE_SPACE) {
			throw UpdateFailure(FailureReason.Storage)
		}
		transferWithRetries(release, partial, isCancelled, onProgress)
		if (!matches(partial, release)) {
			partial.delete()
			throw UpdateFailure(FailureReason.Corrupted)
		}
		if (!partial.renameTo(complete)) throw UpdateFailure(FailureReason.Storage)
		return complete
	}

	private fun transferWithRetries(release: Release, partial: File, isCancelled: () -> Boolean, onProgress: (Long) -> Unit) {
		var failures = 0
		while (partial.length() < release.size) {
			val before = partial.length()
			try {
				transfer(release, partial, isCancelled, onProgress)
				if (partial.length() < release.size) throw UpdateFailure(FailureReason.Offline)
			} catch (failure: UpdateFailure) {
				if (failure.reason != FailureReason.Offline && failure.reason != FailureReason.Server) throw failure
				if (isCancelled()) throw failure
				if (partial.length() > before) failures = 0
				failures += 1
				if (failures >= attempts) throw failure
				pause(1000L shl (failures - 1))
			}
		}
	}

	private fun transfer(release: Release, partial: File, isCancelled: () -> Boolean, onProgress: (Long) -> Unit) {
		val offset = partial.length()
		connected(release.url, offset) { connection ->
			val resumes = connection.responseCode == HttpURLConnection.HTTP_PARTIAL &&
				connection.getHeaderField("Content-Range")?.startsWith("bytes $offset-") == true
			if (connection.responseCode == 416) {
				partial.delete()
				throw UpdateFailure(FailureReason.Server)
			}
			if (!resumes && connection.responseCode != HttpURLConnection.HTTP_OK) throw UpdateFailure(FailureReason.Server)
			connection.inputStream.use { input ->
				FileOutputStream(partial, resumes).use { output ->
					var written = if (resumes) offset else 0L
					onProgress(written)
					val buffer = ByteArray(BUFFER_SIZE)
					while (true) {
						if (isCancelled()) throw UpdateFailure(FailureReason.Offline)
						val count = input.read(buffer)
						if (count < 0) break
						written += count
						if (written > release.size) {
							output.close()
							partial.delete()
							throw UpdateFailure(FailureReason.Corrupted)
						}
						try {
							output.write(buffer, 0, count)
						} catch (error: IOException) {
							throw UpdateFailure(FailureReason.Storage, error)
						}
						onProgress(written)
					}
				}
			}
		}
	}

	private fun <T> connected(url: String, offset: Long = 0, use: (HttpURLConnection) -> T): T {
		val connection = URI(url).toURL().openConnection() as HttpURLConnection
		try {
			connection.connectTimeout = 15_000
			connection.readTimeout = 20_000
			connection.useCaches = false
			connection.setRequestProperty("Accept-Encoding", "identity")
			connection.setRequestProperty("Cache-Control", "no-cache")
			if (offset > 0) connection.setRequestProperty("Range", "bytes=$offset-")
			return use(connection)
		} catch (error: IOException) {
			throw UpdateFailure(FailureReason.Offline, error)
		} finally {
			connection.disconnect()
		}
	}

	private fun matches(file: File, release: Release): Boolean =
		file.length() == release.size && file.inputStream().use { copyHashed(it) { _, _ -> } } == release.sha256

	private fun InputStream.readAtMost(limit: Int): ByteArray {
		val bytes = ByteArray(limit)
		var filled = 0
		while (filled < limit) {
			val count = read(bytes, filled, limit - filled)
			if (count < 0) break
			filled += count
		}
		return bytes.copyOf(filled)
	}

	private companion object {
		const val BUFFER_SIZE = 64 * 1024
		const val SPARE_SPACE = 16L * 1024 * 1024
	}
}

fun copyHashed(input: InputStream, write: (ByteArray, Int) -> Unit): String {
	val digest = MessageDigest.getInstance("SHA-256")
	val buffer = ByteArray(64 * 1024)
	while (true) {
		val count = input.read(buffer)
		if (count < 0) break
		digest.update(buffer, 0, count)
		write(buffer, count)
	}
	return digest.digest().joinToString("") { "%02x".format(it) }
}
