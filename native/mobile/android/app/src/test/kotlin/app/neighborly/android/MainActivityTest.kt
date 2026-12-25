package app.neighborly.android

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.Uri
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36])
class MainActivityTest {
	private fun start(intent: Intent = Intent(Intent.ACTION_MAIN)): MainActivity =
		Robolectric.buildActivity(MainActivity::class.java, intent).create().start().get()

	private fun site(activity: MainActivity) = activity.findViewById<ViewGroup>(R.id.site).getChildAt(0) as WebView

	private fun lastAddress(activity: MainActivity) = shadowOf(site(activity)).lastLoadedUrl

	@Test
	fun opensHomeWithMarker() {
		val activity = start()
		assertEquals("${BuildConfig.ORIGIN}/home", lastAddress(activity))
		assertTrue(site(activity).settings.userAgentString.endsWith("NeighborlyApp/${BuildConfig.VERSION_NAME} (${BuildConfig.MARKER})"))
		assertFalse(site(activity).settings.allowFileAccess)
	}

	@Test
	fun opensDeepLinks() {
		assertEquals("${BuildConfig.ORIGIN}/c/oak", lastAddress(start(Intent(Intent.ACTION_VIEW, Uri.parse("neighborly://c/oak")))))
		assertEquals("${BuildConfig.ORIGIN}/home", lastAddress(start(Intent(Intent.ACTION_VIEW, Uri.parse("https://evil.test/")))))
	}

	@Test
	fun receivesSharedPhotos() {
		val intent = Intent(Intent.ACTION_SEND_MULTIPLE).setType("image/*")
			.putExtra(Intent.EXTRA_SUBJECT, "Bench")
			.putParcelableArrayListExtra(
				Intent.EXTRA_STREAM,
				arrayListOf(Uri.parse("content://photos/1"), Uri.parse("file:///data/secret"), Uri.parse("content://app.neighborly.android.files/x")),
			)
		assertEquals("${BuildConfig.ORIGIN}/share?title=Bench&files=1", lastAddress(start(intent)))
	}

	@Test
	fun asksOnlyForExpectedPermissions() {
		val context = RuntimeEnvironment.getApplication() as Context
		val flags = android.content.pm.PackageManager.GET_PERMISSIONS
		val permissions = context.packageManager.getPackageInfo(context.packageName, flags).requestedPermissions.orEmpty().toSet()
		assertEquals(
			setOf("INTERNET", "ACCESS_NETWORK_STATE", "ACCESS_COARSE_LOCATION", "ACCESS_FINE_LOCATION", "POST_NOTIFICATIONS"),
			permissions.filter { it.startsWith("android.permission.") }.map { it.removePrefix("android.permission.") }.toSet(),
		)
	}

	@Test
	fun drawsProblemScreens() {
		mapOf(
			"phone-light" to "w360dp-h740dp-notnight-xhdpi",
			"phone-dark-sk" to "sk-w360dp-h740dp-night-xhdpi",
			"tablet" to "sw800dp-w1280dp-h800dp-land-notnight-mdpi",
			"land" to "w740dp-h360dp-land-notnight-xhdpi",
		).forEach { (name, qualifiers) ->
			RuntimeEnvironment.setQualifiers(qualifiers)
			Problem.entries.forEach { capture(name, it) }
		}
	}

	private fun capture(name: String, problem: Problem) {
		val activity = start()
		activity.showProblem(problem, "${BuildConfig.ORIGIN}/home")
		val root = activity.findViewById<View>(R.id.root)
		val metrics = activity.resources.displayMetrics
		root.measure(
			View.MeasureSpec.makeMeasureSpec(metrics.widthPixels, View.MeasureSpec.EXACTLY),
			View.MeasureSpec.makeMeasureSpec(metrics.heightPixels, View.MeasureSpec.EXACTLY),
		)
		root.layout(0, 0, metrics.widthPixels, metrics.heightPixels)
		val bitmap = Bitmap.createBitmap(metrics.widthPixels, metrics.heightPixels, Bitmap.Config.ARGB_8888)
		root.draw(Canvas(bitmap))
		val file = File("build/screenshots/$name-${problem.name.lowercase()}.png")
		file.parentFile?.mkdirs()
		file.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
		assertTrue(activity.findViewById<View>(R.id.retry).isClickable)
	}
}
