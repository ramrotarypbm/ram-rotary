# Aplikasi Android RAM Rotary (APK)

Aplikasi ini membungkus https://ram-rotary.vercel.app dalam WebView layar penuh.
Isinya selalu mengikuti website, jadi deploy website otomatis memperbarui aplikasi.
Build ulang APK hanya perlu kalau ikon, nama, atau perilaku pembungkusnya diubah.

- Paket: `id.ramrotary.app`, minSdk 24 (Android 7), targetSdk 34.
- File APK siap unduh: `download/ram-rotary.apk` (di website: `/download/ram-rotary.apk`).
- Aplikasi dikenali website lewat user agent `RAMRotaryApp/…` (layar pembuka dan perilaku seperti PWA).

## Build

Perlu JDK 17+, Gradle 8.9+, dan Android SDK (platform 35, build-tools 35).

1. Buat `android/local.properties` berisi `sdk.dir=/path/ke/android-sdk`.
2. Buat `android/keystore.properties` (jangan di-commit):
   ```
   storeFile=/path/ke/ram-rotary-release.jks
   storePassword=...
   keyAlias=ramrotary
   keyPassword=...
   ```
   Update APK harus ditandatangani dengan keystore yang sama, kalau tidak HP menolak memperbarui.
3. `cd android && gradle assembleRelease`
4. Naikkan `versionCode` di `app/build.gradle`, lalu salin `app/build/outputs/apk/release/app-release.apk` ke `download/ram-rotary.apk`.
