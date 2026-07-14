# Media Player

A browser-based media player with a folder library, full playback controls, fullscreen,
and a **Screen Fit** tool that shrinks/pans the picture so it stops spilling off a
physical screen when your projector/Android TV/Google TV has no digital zoom of its own.

## Setup

```
npm install
```

Point the server at your media folder (any folder containing video/audio files and
subfolders). If you skip this, a `media/` folder is created next to `server.js` and used
by default.

Windows PowerShell:
```
$env:MEDIA_DIR = "D:\Movies"
npm start
```

Bash:
```
MEDIA_DIR=/d/Movies npm start
```

Then open `http://localhost:8080` in a browser. To watch on a projector/TV that's on the
same network, find this machine's LAN IP (`ipconfig`) and open
`http://<that-ip>:8080` on the TV's browser instead.

## Features

- **Library browser** — navigate folders/subfolders, see video/audio files with sizes.
- **Playback controls** — play/pause, seek bar, ±10s skip, next/prev within a folder
  (auto-advances to the next file when one ends), volume/mute, playback speed (0.5x–2x).
- **Subtitles** — auto-detected sidecar `.vtt`/`.srt` files with the same base name as
  the video (e.g. `movie.mp4` + `movie.srt`); `.srt` is converted to WebVTT on the fly.
  Toggle with the **CC** button.
- **Fullscreen** — the fullscreen (⤢) button, or press `f`.
- **Screen Fit (the shrink/zoom feature)** — the ⛶ button (or press `s`) opens a panel
  with `+`/`−` to shrink or enlarge the picture and arrow buttons to pan it, so you can
  manually fit the image inside a physical screen that's smaller than the projector's
  throw. Settings are saved in the browser (`localStorage`) and reapplied automatically
  next time, so you only need to tune it once per device.
- **TV remote friendly** — all controls are real focusable buttons/sliders, so a Google
  TV/Android TV remote's D-pad + OK/Back work out of the box via the browser's built-in
  spatial navigation and native range-input arrow-key handling. Back/Escape exits the
  Screen Fit panel first, then exits the player.

## Format support (automatic transcoding)

Whatever the browser can decode natively — H.264/VP8/VP9/AV1 video, AAC/MP3/Opus/Vorbis/
FLAC audio — plays directly from disk with full range-request seeking (fast, no CPU cost).

Anything else (HEVC/H.265, WMA, DTS, old DivX/Xvid, etc.) is detected automatically:
when you open a file, the server runs `ffprobe` on it, and if its video or audio codec
isn't browser-safe, playback transparently switches to `/api/transcode`, which pipes the
file through `ffmpeg` live — re-encoding only the track that actually needs it (e.g. HEVC
video is converted to H.264 while already-compatible audio is passed through untouched).

This needs an `ffmpeg`/`ffprobe` build available. The server looks for a folder named
`ffmpeg-*/bin/ffmpeg(.exe)` next to `server.js` first (that's how it's currently set up —
see the `ffmpeg-7.0.1-essentials_build` folder), then `FFMPEG_PATH`/`FFPROBE_PATH` env
vars, then falls back to `ffmpeg`/`ffprobe` on your system `PATH`.

**Trade-off**: transcoded files don't have real byte-range seeking, since the piped ffmpeg
output isn't a static file. Skipping/scrubbing instead restarts the ffmpeg stream at the
new position — this takes a moment longer than the instant seek you get on natively
playable files, but works correctly, including repeated seeks.

## Project layout

```
server.js            Express server: folder browse API, range-enabled media streaming,
                      SRT->VTT subtitle conversion, path-traversal guarded.
transcode.js          ffmpeg/ffprobe wrapper: codec probing + on-the-fly transcode streaming.
public/
  index.html
  css/style.css
  js/library.js       Folder/file browsing UI
  js/player.js         Playback controls, keyboard/remote shortcuts, playlist advance
  js/screenfit.js       Shrink/pan zoom tool + persistence
  js/app.js             View switching (library <-> player)
```
