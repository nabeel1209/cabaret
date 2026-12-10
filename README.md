# Cabaret

Cabaret is a web player for YouTube Music, with shared listening rooms and
synchronized YouTube video playback. **Listen Together** shares the music
queue and supports song requests. **Watch Together** uses YouTube’s embedded
player and works without an extension.

## Run Cabaret

- [Web and browser extension](web/README.md) covers setup, extension builds,
  and deployment.
- [Go backend](backend/README.md) runs the room and playback sync APIs.
- [Cabaret for Android](CABARET-NOTICE.md#cabaret-for-android) is the native
  phone app, built from the `app` module's `cabaret` flavor.
- [Playlist MCP](mcp/README.md) provides assistant-generated playlist links
  for the web app.

## Credits and license

Cabaret is an independent fork of [BitChord](https://github.com/kushagrasinghx/BitChord).
See the [upstream contributor credits](MAINTAINERS.md) and [Cabaret changes](CABARET-NOTICE.md).

The project is distributed under the [GNU GPL v3](LICENSE). See the
[AutoMix notices](web/app/src/playback/automix/NOTICE.md) for its AGPLv3-derived code
and other third-party credits.
