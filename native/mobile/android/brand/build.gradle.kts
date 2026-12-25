import com.android.build.api.dsl.LibraryExtension

plugins {
	id("com.android.library")
}

extensions.configure<LibraryExtension> {
	namespace = "app.neighborly.brand"
	compileSdk = 37

	defaultConfig {
		minSdk = 26
	}

	compileOptions {
		sourceCompatibility = JavaVersion.VERSION_17
		targetCompatibility = JavaVersion.VERSION_17
	}

	lint {
		warningsAsErrors = true
	}
}
