# Cabaret changes

**2026-12-07**. Based on [BitChord](https://github.com/kushagrasinghx/BitChord).
This fork includes a revised web interface and browser extension, song requests
for Listen Together, YouTube Watch Together rooms, and an assistant playlist
import service. This release adopts the Cabaret branding, adds an in-app
upstream credit and source link, and packages the web and backend projects.

See the [GPL-3.0 license](LICENSE) and the
[AutoMix notices](web/app/src/playback/automix/NOTICE.md).

## Cabaret for Android

The `cabaret` Android flavor installs beside BitChord and uses the same native
player. Build a test APK with `./gradlew :app:assembleCabaretDebug`. The matching
Wear OS flavor is bundled by the phone build. To test party changes on a
different server, set `CABARET_PARTY_SERVER` when building. The **Android**
workflow uploads a universal test APK as `cabaret-android-debug`.

The **Cabaret Android Release** GitHub workflow uses the four
`CABARET_KEYSTORE_*` / `CABARET_KEY_*` signing secrets to produce a universal
APK and its Android App Links association. Run it without publishing for the
device and web interoperability checks. Run it with publishing enabled to
create the GitHub release after those checks pass.

Set `VITE_ANDROID_APP_URL` to the released APK or its release page and
`VITE_CABARET_ANDROID_CERT_SHA256` to the colon-separated fingerprint from the
workflow's `assetlinks.json`. Rebuild Cabaret Web and check
`https://music.beel.my.id/.well-known/assetlinks.json` before verifying links on
a phone. People without the app continue to open those links in Cabaret Web.

DM Sans is distributed under the SIL Open Font License included in the APK.
