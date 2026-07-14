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

## Supported formats

Playback support depends on what the browser's `<video>`/`<audio>` element can decode
natively — there's no server-side transcoding. In practice:

- Reliable: `.mp4`/`.m4v` (H.264/AAC), `.webm` (VP8/VP9/AV1 + Opus/Vorbis), `.ogg`/`.ogv`,
  `.mp3`, `.wav`, `.flac`, `.m4a`, `.aac`.
- `.mkv` often plays if the streams inside are H.264/VP9 + AAC/Opus (Chrome supports the
  Matroska container), but not with codecs like DTS or older DivX/Xvid.
- `.avi`/`.wmv` are rarely playable directly in-browser.

If you regularly hit unplayable files, the next step would be adding an optional
ffmpeg-based remux/transcode endpoint on the server — ask if you want that added.

## Project layout

```
server.js            Express server: folder browse API, range-enabled media streaming,
                      SRT->VTT subtitle conversion, path-traversal guarded.
public/
  index.html
  css/style.css
  js/library.js       Folder/file browsing UI
  js/player.js         Playback controls, keyboard/remote shortcuts, playlist advance
  js/screenfit.js       Shrink/pan zoom tool + persistence
  js/app.js             View switching (library <-> player)
```
