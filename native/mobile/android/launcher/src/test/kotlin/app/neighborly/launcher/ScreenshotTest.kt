package app.neighborly.launcher

import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import app.neighborly.brand.R as BrandR
import app.neighborly.update.FailureReason
import app.neighborly.update.Release
import app.neighborly.update.UpdatePlan
import java.io.File
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36])
class ScreenshotTest {
	private val release = Release(
		"app.neighborly.android", 12, "1.2.0", 26, 2_400_000, "", "", false,
		mapOf("en" to "Bookings show free times at a glance.", "sk" to "Rezervácie hneď ukážu voľné časy."),
	)
	private val states = mapOf(
		"checking" to LauncherState.Checking,
		"install" to LauncherState.Available(UpdatePlan.Install(release, isUpdate = false, canOpenInstalled = false)),
		"update" to LauncherState.Available(UpdatePlan.Install(release, isUpdate = true, canOpenInstalled = true)),
		"downloading" to LauncherState.Downloading(1_300_000, 2_400_000),
		"permission" to LauncherState.NeedsPermission(release),
		"confirm" to LauncherState.Confirming,
		"ready" to LauncherState.Ready("1.2.0"),
		"offline" to LauncherState.Failed(FailureReason.Offline, canOpen = true),
		"untrusted" to LauncherState.Failed(FailureReason.Untrusted, canOpen = false),
	)

	@Test
	fun phoneLight() = capture("phone-light", "w360dp-h740dp-notnight-xhdpi")

	@Test
	fun phoneDarkSlovak() = capture("phone-dark-sk", "sk-w360dp-h740dp-night-xhdpi")

	@Test
	fun phoneSmallLargeText() {
		RuntimeEnvironment.setFontScale(1.5f)
		capture("phone-small-text", "sk-w320dp-h568dp-notnight-xhdpi")
	}

	@Test
	fun phoneLandscape() = capture("phone-land", "w740dp-h360dp-land-notnight-xhdpi")

	@Test
	fun tablet() = capture("tablet", "sw800dp-w1280dp-h800dp-land-night-mdpi")

	private fun capture(name: String, qualifiers: String) {
		RuntimeEnvironment.setQualifiers(qualifiers)
		val activity = Robolectric.buildActivity(MainActivity::class.java).create().get()
		val root = activity.findViewById<View>(R.id.root)
		val metrics = activity.resources.displayMetrics
		states.forEach { (state, value) ->
			activity.render(screenFor(activity, value, canNotify = false))
			root.measure(
				View.MeasureSpec.makeMeasureSpec(metrics.widthPixels, View.MeasureSpec.EXACTLY),
				View.MeasureSpec.makeMeasureSpec(metrics.heightPixels, View.MeasureSpec.EXACTLY),
			)
			root.layout(0, 0, metrics.widthPixels, metrics.heightPixels)
			val bitmap = Bitmap.createBitmap(metrics.widthPixels, metrics.heightPixels, Bitmap.Config.ARGB_8888)
			Canvas(bitmap).apply {
				drawColor(activity.getColor(BrandR.color.canvas))
				root.draw(this)
			}
			val file = File("build/screenshots/$name-$state.png")
			file.parentFile?.mkdirs()
			file.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
			assertTrue(file.length() > 0)
		}
	}
}
