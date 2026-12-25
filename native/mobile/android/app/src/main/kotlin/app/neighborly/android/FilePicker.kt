package app.neighborly.android

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Intent
import android.net.Uri
import android.provider.MediaStore
import android.webkit.ValueCallback
import android.webkit.WebChromeClient.FileChooserParams
import androidx.activity.ComponentActivity
import androidx.activity.result.ActivityResult
import androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult
import androidx.core.content.FileProvider
import java.io.File

class FilePicker(private val activity: ComponentActivity) {
	private val launcher = activity.registerForActivityResult(StartActivityForResult(), ::finish)
	private val captures by lazy { File(activity.cacheDir, "captures") }
	private var callback: ValueCallback<Array<Uri>>? = null
	private var capture: File? = null

	var shared: List<Uri> = emptyList()

	fun open(result: ValueCallback<Array<Uri>>, parameters: FileChooserParams) {
		callback?.onReceiveValue(null)
		callback = result
		if (shared.isNotEmpty()) return deliver(shared.take(if (allowsSeveral(parameters)) shared.size else 1).toTypedArray())
		val types = parameters.acceptTypes.flatMap { it.split(',') }.map(String::trim).filter(String::isNotEmpty)
		val takesImages = types.isEmpty() || types.any { it.startsWith("image/") || it == "*/*" }
		val camera = if (takesImages) cameraIntent() else null
		val intent = if (parameters.isCaptureEnabled && camera != null) camera else chooser(parameters, camera)
		try {
			launcher.launch(intent)
		} catch (_: ActivityNotFoundException) {
			deliver(null)
		}
	}

	private fun chooser(parameters: FileChooserParams, camera: Intent?): Intent {
		val pick = parameters.createIntent().putExtra(Intent.EXTRA_ALLOW_MULTIPLE, allowsSeveral(parameters))
		return Intent.createChooser(pick, activity.getString(R.string.choose_file)).apply {
			if (camera != null) putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(camera))
		}
	}

	private fun cameraIntent(): Intent? {
		val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
		if (intent.resolveActivity(activity.packageManager) == null) return null
		captures.deleteRecursively()
		captures.mkdirs()
		val file = File(captures, "photo-${System.currentTimeMillis()}.jpg")
		capture = file
		val address = FileProvider.getUriForFile(activity, "${activity.packageName}.files", file)
		return intent.putExtra(MediaStore.EXTRA_OUTPUT, address).apply {
			clipData = ClipData.newRawUri(null, address)
			addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
		}
	}

	private fun finish(result: ActivityResult) {
		if (result.resultCode != Activity.RESULT_OK) return deliver(null)
		val clip = result.data?.clipData
		val picked = when {
			clip != null -> List(clip.itemCount) { clip.getItemAt(it).uri }
			else -> listOfNotNull(result.data?.data)
		}.filterNotNull().filter(::isForeign)
		val taken = capture?.takeIf { it.length() > 0 }?.let(Uri::fromFile)
		deliver(picked.ifEmpty { listOfNotNull(taken) }.toTypedArray())
	}

	fun isForeign(address: Uri): Boolean =
		address.scheme == "content" && address.authority?.substringAfterLast('@') != "${activity.packageName}.files"

	private fun allowsSeveral(parameters: FileChooserParams) = parameters.mode == FileChooserParams.MODE_OPEN_MULTIPLE

	private fun deliver(files: Array<Uri>?) {
		callback?.onReceiveValue(files)
		callback = null
		capture = null
		shared = emptyList()
	}
}
