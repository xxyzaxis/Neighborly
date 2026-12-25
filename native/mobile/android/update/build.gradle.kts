plugins {
	id("org.jetbrains.kotlin.jvm")
}

kotlin {
	compilerOptions {
		jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
		allWarningsAsErrors = true
	}
}

java {
	sourceCompatibility = JavaVersion.VERSION_17
	targetCompatibility = JavaVersion.VERSION_17
}

dependencies {
	implementation("org.bouncycastle:bcprov-jdk18on:1.87")
	compileOnly("org.json:json:20260814")
	testImplementation("org.json:json:20260814")
	testImplementation("junit:junit:4.13.2")
}
