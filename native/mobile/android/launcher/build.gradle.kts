import com.android.build.api.dsl.ApplicationExtension

plugins {
	id("com.android.application")
}

fun setting(name: String): String = providers.gradleProperty(name).get()

val keystore = providers.environmentVariable("NEIGHBORLY_KEYSTORE").orNull

extensions.configure<ApplicationExtension> {
	namespace = "app.neighborly.launcher"
	compileSdk = 37

	defaultConfig {
		applicationId = "app.neighborly.launcher"
		minSdk = 26
		targetSdk = 37
		versionCode = setting("neighborlyVersionCode").toInt()
		versionName = setting("neighborlyVersionName")
		buildConfigField("String", "MANIFEST_URL", "\"${setting("neighborlyManifestUrl")}\"")
		buildConfigField("String", "MANIFEST_KEYS", "\"${setting("neighborlyManifestKeys")}\"")
		buildConfigField("String", "APP_PACKAGE", "\"app.neighborly.android\"")
	}

	androidResources {
		localeFilters += listOf("en", "sk")
	}

	signingConfigs {
		if (keystore != null) {
			create("release") {
				storeFile = file(keystore)
				storePassword = providers.environmentVariable("NEIGHBORLY_KEYSTORE_PASSWORD").get()
				keyAlias = providers.environmentVariable("NEIGHBORLY_KEY_ALIAS").get()
				keyPassword = providers.environmentVariable("NEIGHBORLY_KEY_PASSWORD").get()
			}
		}
	}

	buildTypes {
		release {
			isMinifyEnabled = true
			isShrinkResources = true
			proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
			signingConfig = signingConfigs.findByName("release")
		}
	}

	buildFeatures {
		buildConfig = true
	}

	compileOptions {
		sourceCompatibility = JavaVersion.VERSION_17
		targetCompatibility = JavaVersion.VERSION_17
	}

	dependenciesInfo {
		includeInApk = false
	}

	packaging {
		resources.excludes += listOf("META-INF/**", "kotlin/**", "DebugProbesKt.bin", "org/bouncycastle/**")
	}

	lint {
		warningsAsErrors = true
		abortOnError = true
		disable += listOf("GradleDependency", "AndroidGradlePluginVersion", "NewerVersionAvailable")
	}

	testOptions {
		unitTests.isIncludeAndroidResources = true
	}
}

dependencies {
	implementation(project(":brand"))
	implementation(project(":update"))
	testImplementation("junit:junit:4.13.2")
	testImplementation("org.robolectric:robolectric:4.18.1")
}

if (keystore != null) {
	check(setting("neighborlyManifestUrl").startsWith("https://")) { "neighborlyManifestUrl must use HTTPS" }
	check(setting("neighborlyManifestKeys").isNotBlank()) { "Signed builds need neighborlyManifestKeys" }
}
