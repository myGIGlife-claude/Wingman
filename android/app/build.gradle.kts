import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.google.services)
}

// The permanent release key lives outside the repo (see README, "Release signing"). Without it, release builds come out unsigned and debug builds still work.
val signing = Properties().apply {
    val f = file(System.getenv("WINGMAN_SIGNING") ?: "${System.getProperty("user.home")}/.config/wingman/signing.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

android {
    namespace = "com.wingman.app"
    compileSdk = 37
    buildFeatures { buildConfig = true }
    defaultConfig {
        applicationId = "com.wingman.app"
        minSdk = 26
        targetSdk = 36
        versionCode = 77
        versionName = "1.48"
        // The server every install talks to, built in so players never type it. Override with -Pwingman.backend=... for your own backend.
        buildConfigField("String", "DEFAULT_BACKEND", "\"${(project.findProperty("wingman.backend") as String?) ?: "https://wingman.mygiglife.workers.dev"}\"")
    }
    // The Torn screen runs the same scripts Torn PDA installs. One copy, packed from /userscript.
    sourceSets { getByName("main") { assets.directories.add("../../userscript") } }
    androidResources { ignoreAssetsPattern = "!*.mjs" }
    lint { checkReleaseBuilds = false } // the release lint needs extra downloads; the debug build and tests already run on every change
    signingConfigs {
        if (signing.getProperty("storeFile") != null) create("release") {
            storeFile = file(signing.getProperty("storeFile")); storePassword = signing.getProperty("storePassword")
            keyAlias = signing.getProperty("keyAlias"); keyPassword = signing.getProperty("keyPassword")
        }
    }
    buildTypes {
        release { isMinifyEnabled = true; isShrinkResources = true; proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro"); signingConfig = signingConfigs.findByName("release") }
    }
}

dependencies {
    implementation(platform(libs.firebase.bom))
    implementation(libs.firebase.messaging)
    implementation(libs.work)
    implementation(libs.core.ktx)
    implementation(libs.webkit)
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
