# BitChord Desktop — macOS, Linux and Windows

The existing Android data layer in `:shared` is reused by the JVM desktop app
in `:desktopApp`. Its Compose UI lives in `:desktopUi`; Android continues to use
`:sharedUi`.

## Requirements

- JDK 21 (including `jpackage` for installers).
- macOS: Apple Silicon or Intel; build on the architecture you want to ship.
- Linux: x86_64 with a graphical desktop (GTK 3, X11/XWayland, OpenGL and ALSA).
- Windows: Windows 10 or 11 on x64. Build with an x64 JDK, WiX 3, CMake,
  MinGW-w64 and Ninja on PATH for the installers and native integrations.
- CMake and a C++17 compiler to include the native Automix analyser. Without
  CMake the application builds with Automix analysis unavailable.
- Linux packaging: `sudo apt-get install rpm fakeroot binutils` on Ubuntu.

Android SDK is optional. Use `-Pbitchord.desktopOnly=true` to exclude Android
modules even on a machine with an SDK. Android builds still include the Android
target of `:shared` when an SDK is configured.

## Run and test

```bash
./gradlew -Pbitchord.desktopOnly=true :desktopApp:run
./gradlew -Pbitchord.desktopOnly=true :shared:jvmTest :desktopUi:jvmTest :desktopApp:test
```

On Windows, use `.\gradlew.bat` instead of `./gradlew`.

Set `JAVA_HOME` to a JDK 21 installation if Java is not selected in your shell.
For Homebrew's `openjdk@21` on Apple Silicon:

```bash
export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
```

## Create installers

Build native installers on the target OS. The packages bundle a Java runtime
and the selected platform's FFmpeg/JavaFX/Skia native libraries.

macOS:

```bash
./gradlew -Pbitchord.desktopOnly=true :desktopApp:packageDmg :desktopApp:packagePkg
```

Linux:

```bash
./gradlew -Pbitchord.desktopOnly=true :desktopApp:packageDeb :desktopApp:packageRpm
```

Windows (PowerShell):

```powershell
.\gradlew.bat "-Pbitchord.desktopOnly=true" :desktopApp:packageExe :desktopApp:packageMsi
.\gradlew.bat "-Pbitchord.desktopOnly=true" :desktopApp:windowsPortable
```

Installers bundle Java. The portable ZIP in `desktopApp/build/distributions/`
requires Java 21 or newer (x64) in `JAVA_HOME` or on PATH. Extract the entire ZIP
and run `BitChord.bat`.

Installer files are under `desktopApp/build/compose/binaries/main/{dmg,pkg,deb,rpm,exe,msi}/`.
A standalone application bundle is available with `:desktopApp:createDistributable`.
On macOS it is `desktopApp/build/compose/binaries/main/app/BitChord.app`.
Builds are unsigned unless signing is separately configured.

An optional Linux AppImage wrapper is available if `appimagetool` is installed:

```bash
./gradlew -Pbitchord.desktopOnly=true :desktopApp:createDistributable
bash desktopApp/packaging/appimage.sh \
  desktopApp/build/compose/binaries/main/app/BitChord \
  dist/BitChord-linux-x86_64.AppImage
```

The default version comes from the root project's version. Override with
`-Pbitchord.version=1.2.3`. Optional service credentials are read from
`local.properties` or matching environment variables (`LASTFM_API_KEY`,
`LASTFM_SECRET`, `LISTEN_TOGETHER_SERVER`, `MODULE_INDEX_URL`).

## CI and verification limits

`.github/workflows/desktop.yml` runs tests and builds installers on Linux x86_64,
Windows x64, macOS Apple Silicon and macOS Intel. On Linux it installs the DEB
and checks that the launcher opens a window on a virtual display. On Windows
it installs the MSI and checks that the application survives startup. The
workflow uploads the packages as build artifacts.

Each push to `main` also publishes a desktop prerelease in the repository's
GitHub Releases once all four builds pass. Download the `.msi`, `.exe` or
portable ZIP for Windows x64, the `.dmg` or `.pkg` for your Mac's architecture,
or the `.deb` or `.rpm` for Linux x64. Each prerelease links to the commit it was
built from.

For interactive verification on each target OS, resize or snap the app, open
Settings and Now Playing, sign in, play a track, seek, and confirm sound and
system media controls. Test the RPM on an RPM-based distribution and check
Windows 10/11 on a logged-in desktop before releasing.

Linux ARM packages are not configured. Android-specific services and USB output
are not automatically portable; desktop playback uses its own audio engine.

## Window sizing

The initial window is capped at 1220 × 780 logical units and fits within the
current display's usable area (excluding the menu bar, Dock or taskbar). AWT
already accounts for Retina/HiDPI scaling. Moving to a smaller monitor updates
the minimum size and brings the window back within its usable bounds.
Below 980 logical units the app uses compact navigation; queue and lyrics panels
overlay the page below 1180 units instead of squeezing its content.

Window geometry tests cover 800×600 through 3840×2160, reserved screen space,
and monitors positioned to the left of the primary display. These checks do
not replace visual and audio testing on a real Linux desktop.

## macOS Now Playing

The macOS native bridge publishes track title, artist, album, artwork, playback
state and timeline to MediaPlayer's Now Playing center. System play/pause,
next/previous and seek commands use the same player actions as the application.
CMake and the macOS command line tools are required when building this bridge.
After installing an updated build, fully quit the previous app before launching it.

Native integration test (after building the app):

```bash
ctest --test-dir desktopApp/build/native/macos --output-on-failure
```

## macOS edge snapping

Drag an empty part of the sidebar caption or player toolbar and release near an
edge: the top fills the usable screen, and the left/right edges use the matching
half. Menu bar and Dock space are excluded. Dragging a snapped window away restores
its previous size. On displays too narrow for a readable half, snapping uses the
full work area. The macOS minimum size is 640 × 400 logical units, capped by the
current screen. Snapping is handled by the custom frame without changing AppKit
window styles at runtime.

Snap resizing uses a 220 ms ease-out transition and follows the display refresh
rate (up to 120 Hz). Starting another drag cancels the transition immediately.
Restore keeps the cursor's grab point instead of clamping the window away from
it. The Reduce Animation preference disables the transition.

## Listen Together with mobile

Desktop and Android use the same built-in party service, configured once in the
root build file. No separate server setup is required for normal use. Sign in to
YouTube Music, then open Settings → Listen together. Leave the custom server
address blank and choose Use built-in if a previous custom address was saved.
Create a party or enter the six-character code shown on the mobile device.
All participants must use the same party server. Local audio files are not shared.
`LISTEN_TOGETHER_SERVER` remains available for custom builds.

An opt-in live compatibility test creates one temporary room with two synthetic
identities, verifies WebSocket welcome, track selection, pause and seek, and
leaves both memberships afterwards. Ordinary test runs skip it:

```bash
BITCHORD_PARTY_SMOKE_URL=https://api.bitchord.kushagrasingh.in \
  ./gradlew -Pbitchord.desktopOnly=true :desktopApp:test --tests '*DesktopListenTogetherLiveTest'
```

The shared production default is `https://api.bitchord.kushagrasingh.in`. The old
Render deployment has a separate in-memory party store; a code created on one
is not available on the other. Leave the custom server blank (Use built-in),
or set this same production URL on all participants.
