import com.android.build.api.dsl.ApplicationExtension

plugins {
	id("com.android.application")
}

fun setting(name: String): String = providers.gradleProperty(name).get()

val origin = setting("neighborlyOrigin").removeSuffix("/")
val keystore = providers.environmentVariable("NEIGHBORLY_KEYSTORE").orNull

extensions.configure<ApplicationExtension> {
	namespace = "app.neighborly.android"
	compileSdk = 37

	defaultConfig {
		applicationId = "app.neighborly.android"
		minSdk = 26
		targetSdk = 37
		versionCode = setting("neighborlyVersionCode").toInt()
		versionName = setting("neighborlyVersionName")
		buildConfigField("String", "ORIGIN", "\"$origin\"")
		manifestPlaceholders["host"] = uri(origin).host
	}

	flavorDimensions += "store"
	productFlavors {
		create("play") {
			dimension = "store"
			buildConfigField("String", "MARKER", "\"android; play; NoPurchases\"")
		}
		create("direct") {
			dimension = "store"
			buildConfigField("String", "MARKER", "\"android; direct\"")
		}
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
		resources.excludes += listOf("META-INF/**", "kotlin/**", "DebugProbesKt.bin")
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
	implementation("androidx.activity:activity:1.13.1")
	implementation("androidx.webkit:webkit:1.18.0")
	testImplementation("junit:junit:4.13.2")
	testImplementation("org.robolectric:robolectric:4.18.1")
}

val webAddress = uri(origin)
check(webAddress.path.isEmpty() && webAddress.host != null) { "neighborlyOrigin must be an origin such as https://example.com" }
check(keystore == null || webAddress.scheme == "https") { "Signed builds need an HTTPS origin" }
