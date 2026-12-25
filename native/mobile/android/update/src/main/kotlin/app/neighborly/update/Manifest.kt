package app.neighborly.update

data class Release(
	val packageName: String,
	val versionCode: Long,
	val versionName: String,
	val minimumSdk: Int,
	val size: Long,
	val sha256: String,
	val url: String,
	val required: Boolean,
	val notes: Map<String, String>,
) {
	fun notesFor(language: String): String? = notes[language] ?: notes["en"]
}

data class Manifest(
	val issuedAt: Long,
	val expiresAt: Long,
	val app: Release,
	val launcher: Release?,
)
