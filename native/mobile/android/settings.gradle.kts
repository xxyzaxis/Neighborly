pluginManagement {
	repositories {
		google()
		maven("https://maven-central.storage-download.googleapis.com/maven2/")
		mavenCentral()
		gradlePluginPortal()
	}
}

dependencyResolutionManagement {
	repositoriesMode = RepositoriesMode.FAIL_ON_PROJECT_REPOS
	repositories {
		google()
		maven("https://maven-central.storage-download.googleapis.com/maven2/")
		mavenCentral()
	}
}

rootProject.name = "Neighborly"
include(":app", ":brand", ":launcher", ":update")
