package app.neighborly.update

import org.junit.Assert.assertEquals
import org.junit.Test

class UpdatePlanTest {
	private val app = Release("app", 12, "1.2.0", 26, 10, "", "", false, emptyMap())
	private val launcher = app.copy(packageName = "launcher", versionCode = 3)
	private val manifest = Manifest(1, 0, app, launcher)
	private val installed = InstalledPackage(12, "1.2.0", signedByUs = true, managedByStore = false)

	@Test
	fun installsMissingApp() {
		assertEquals(UpdatePlan.Install(app, isUpdate = false, canOpenInstalled = false), planUpdate(manifest, null, 3, 36))
	}

	@Test
	fun updatesOlderApp() {
		assertEquals(UpdatePlan.Install(app, isUpdate = true, canOpenInstalled = true), planUpdate(manifest, installed.copy(versionCode = 11), 3, 36))
	}

	@Test
	fun requiredUpdateCannotBeSkipped() {
		val required = manifest.copy(app = app.copy(required = true))
		assertEquals(false, (planUpdate(required, installed.copy(versionCode = 11), 3, 36) as UpdatePlan.Install).canOpenInstalled)
	}

	@Test
	fun neverDowngrades() {
		assertEquals(UpdatePlan.Current, planUpdate(manifest, installed.copy(versionCode = 13), 9, 36))
	}

	@Test
	fun updatesLauncherAfterApp() {
		assertEquals(UpdatePlan.Install(launcher, isUpdate = true, canOpenInstalled = true), planUpdate(manifest, installed, 2, 36))
		assertEquals(UpdatePlan.Current, planUpdate(manifest, installed, 3, 36))
	}

	@Test
	fun leavesForeignAndStoreCopiesAlone() {
		val old = installed.copy(versionCode = 1)
		assertEquals(UpdatePlan.ManagedElsewhere, planUpdate(manifest, old.copy(signedByUs = false), 3, 36))
		assertEquals(UpdatePlan.ManagedElsewhere, planUpdate(manifest, old.copy(managedByStore = true), 3, 36))
	}

	@Test
	fun respectsMinimumSdk() {
		val newer = manifest.copy(app = app.copy(minimumSdk = 30))
		assertEquals(UpdatePlan.Unsupported(newer.app), planUpdate(newer, null, 3, 28))
		assertEquals(UpdatePlan.Current, planUpdate(newer, installed.copy(versionCode = 11), 3, 28))
	}
}
