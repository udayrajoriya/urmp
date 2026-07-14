// Playback: transport controls, keyboard/remote shortcuts, subtitles, playlist advance.
const Player = (() => {
  const stage = document.getElementById('stage');
  const videoEl = document.getElementById('video');
  const controlBar = document.getElementById('control-bar');
  const audioBadge = document.getElementById('audio-badge');
  const audioTitle = document.getElementById('audio-title');
  const tapCatcher = document.getElementById('tap-catcher');
  const nowPlayingEl = document.getElementById('now-playing');
  const errorEl = document.getElementById('playback-error');

  const seekEl = document.getElementById('seek');
  const volumeEl = document.getElementById('volume');
  const timeCurrentEl = document.getElementById('time-current');
  const timeDurationEl = document.getElementById('time-duration');

  const btnPlay = document.getElementById('btn-play');
  const btnPrev = document.getElementById('btn-prev');
  const btnNext = document.getElementById('btn-next');
  const btnBack10 = document.getElementById('btn-back10');
  const btnFwd10 = document.getElementById('btn-fwd10');
  const btnMute = document.getElementById('btn-mute');
  const btnSpeed = document.getElementById('btn-speed');
  const btnSub = document.getElementById('btn-sub');
  const btnFit = document.getElementById('btn-fit');
  const btnFullscreen = document.getElementById('btn-fullscreen');
  const btnClose = document.getElementById('btn-close');

  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  const SKIP_SECONDS = 10;

  let playlist = [];
  let currentIndex = -1;
  let seeking = false;
  let speedIndex = 2; // 1x
  let subtitleTrack = null;
  let hideTimer = null;
  let onClose = null;

  // Playback source: 'direct' streams /media/<path> with native range-request seeking.
  // 'transcode' streams /api/transcode, used when the file's codecs aren't browser-safe
  // (e.g. HEVC video). Transcoded seeking restarts the ffmpeg stream at a new offset
  // rather than seeking within the buffered range, since the piped output isn't
  // byte-range addressable.
  let source = { mode: 'direct', offset: 0, duration: 0 };

  function fmtTime(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    sec = Math.floor(sec);
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const mm = h ? String(m).padStart(2, '0') : m;
    const ss = String(s).padStart(2, '0');
    return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function mediaUrl(relPath) {
    return `/media/${relPath.split('/').map(encodeURIComponent).join('/')}`;
  }

  function transcodeUrl(relPath, startSeconds) {
    const q = `path=${encodeURIComponent(relPath)}&t=${startSeconds || 0}`;
    return `/api/transcode?${q}`;
  }

  function absoluteTime() {
    return source.mode === 'transcode' ? source.offset + videoEl.currentTime : videoEl.currentTime;
  }

  function effectiveDuration() {
    return source.duration || videoEl.duration || 0;
  }

  function load(file, siblings, index) {
    playlist = (siblings || []).filter((f) => f.kind === 'video' || f.kind === 'audio');
    currentIndex = playlist.findIndex((f) => f.path === file.path);
    if (currentIndex === -1) { playlist = [file]; currentIndex = 0; }
    playCurrent();
  }

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.hidden = false;
    console.error('[player]', msg);
  }

  function clearError() {
    errorEl.hidden = true;
    errorEl.textContent = '';
  }

  // Direct-mode seeking never goes through here (it just sets videoEl.currentTime),
  // so startSeconds is only ever nonzero when (re)starting a transcode stream.
  function startSource(file, startSeconds) {
    if (source.mode === 'transcode') {
      videoEl.src = transcodeUrl(file.path, startSeconds);
      source.offset = startSeconds;
    } else {
      videoEl.src = mediaUrl(file.path);
    }
    videoEl.playbackRate = SPEEDS[speedIndex];
    videoEl.load();
    videoEl.play().catch((err) => {
      console.warn('[player] play() rejected:', err.name, err.message);
      if (err.name === 'NotAllowedError') {
        showError('Playback was blocked by the browser. Press the play button to start.');
      }
    });
  }

  async function playCurrent() {
    const file = playlist[currentIndex];
    if (!file) return;

    clearError();

    // Drop any previous <track>.
    videoEl.querySelectorAll('track').forEach((t) => t.remove());
    subtitleTrack = null;

    source = { mode: 'direct', offset: 0, duration: 0 };

    try {
      const res = await fetch(`/api/probe?path=${encodeURIComponent(file.path)}`);
      if (res.ok) {
        const info = await res.json();
        source.duration = info.duration || 0;
        source.mode = info.playableDirectly ? 'direct' : 'transcode';
        console.log('[player] probe', file.name, info);
      }
    } catch (err) {
      console.warn('[player] probe failed, falling back to direct playback:', err.message);
    }

    // playCurrent may be superseded by a newer call (rapid next/prev clicks) while the
    // probe fetch above was in flight; bail out if so.
    if (playlist[currentIndex] !== file) return;

    console.log('[player] loading', file.path, 'mode=', source.mode);
    startSource(file, 0);

    seekEl.max = String(Math.floor(source.duration || 0));
    timeDurationEl.textContent = fmtTime(source.duration);

    const isAudio = file.kind === 'audio';
    audioBadge.hidden = !isAudio;
    audioTitle.textContent = file.name;

    nowPlayingEl.textContent = file.name;
    btnPrev.disabled = currentIndex <= 0;
    btnNext.disabled = currentIndex >= playlist.length - 1;

    if (file.subtitle) {
      const track = document.createElement('track');
      track.kind = 'subtitles';
      track.label = 'Subtitles';
      track.src = `/api/subtitle?path=${encodeURIComponent(file.subtitle)}`;
      track.default = false;
      videoEl.appendChild(track);
      subtitleTrack = track;
      btnSub.hidden = false;
      btnSub.classList.remove('active');
    } else {
      btnSub.hidden = true;
    }

    showControls();
  }

  function seekTo(t) {
    t = Math.min(Math.max(0, t), effectiveDuration() || Infinity);
    const file = playlist[currentIndex];
    if (source.mode === 'transcode' && file) {
      startSource(file, t);
    } else {
      videoEl.currentTime = t;
    }
  }

  function playAt(index) {
    if (index < 0 || index >= playlist.length) return;
    currentIndex = index;
    playCurrent();
  }

  function togglePlay() {
    if (videoEl.paused || videoEl.ended) videoEl.play().catch(() => {});
    else videoEl.pause();
  }

  function skip(seconds) {
    seekTo(absoluteTime() + seconds);
  }

  function cycleSpeed() {
    speedIndex = (speedIndex + 1) % SPEEDS.length;
    videoEl.playbackRate = SPEEDS[speedIndex];
    btnSpeed.textContent = `${SPEEDS[speedIndex]}x`;
  }

  function toggleMute() {
    videoEl.muted = !videoEl.muted;
    btnMute.innerHTML = videoEl.muted ? '&#128263;' : '&#128266;';
  }

  function toggleSubtitle() {
    if (!subtitleTrack) return;
    const showing = subtitleTrack.track.mode === 'showing';
    subtitleTrack.track.mode = showing ? 'disabled' : 'showing';
    btnSub.classList.toggle('active', !showing);
  }

  // Deliberately NOT using the browser Fullscreen API here. On several Android TV /
  // Google TV browsers, calling requestFullscreen() on an element containing a playing
  // <video> hands control to the OS's native video player chrome, which hides our
  // custom controls and ignores Screen Fit's zoom/pan transform. The player view
  // already fills the entire viewport as soon as a file is opened, so "fullscreen"
  // here just means covering any remaining browser chrome via CSS, which keeps
  // everything on our own page and under our own control.
  function isFullscreen() {
    return stage.classList.contains('stage-fullscreen');
  }

  function toggleFullscreen() {
    stage.classList.toggle('stage-fullscreen');
  }

  function showControls() {
    controlBar.classList.remove('hidden');
    clearTimeout(hideTimer);
    if (!videoEl.paused && !ScreenFit.isOpen()) {
      hideTimer = setTimeout(() => controlBar.classList.add('hidden'), 3500);
    }
  }

  function close() {
    videoEl.pause();
    videoEl.removeAttribute('src');
    videoEl.load();
    stage.classList.remove('stage-fullscreen');
    ScreenFit.close();
    if (onClose) onClose();
  }

  // Some TV browsers/WebViews programmatically flip the native `controls` attribute
  // back on for a playing <video> (e.g. when it detects large-viewport video). Fight
  // back immediately so our own control bar stays the only UI.
  function guardAgainstNativeControls() {
    if (videoEl.controls) videoEl.controls = false;
    const observer = new MutationObserver(() => {
      if (videoEl.controls) {
        console.warn('[player] browser re-enabled native video controls; disabling');
        videoEl.controls = false;
      }
    });
    observer.observe(videoEl, { attributes: true, attributeFilter: ['controls'] });
  }

  function wireEvents() {
    guardAgainstNativeControls();
    btnPlay.addEventListener('click', togglePlay);
    btnPrev.addEventListener('click', () => playAt(currentIndex - 1));
    btnNext.addEventListener('click', () => playAt(currentIndex + 1));
    btnBack10.addEventListener('click', () => skip(-SKIP_SECONDS));
    btnFwd10.addEventListener('click', () => skip(SKIP_SECONDS));
    btnMute.addEventListener('click', toggleMute);
    btnSpeed.addEventListener('click', cycleSpeed);
    btnSub.addEventListener('click', toggleSubtitle);
    btnFit.addEventListener('click', () => (ScreenFit.isOpen() ? ScreenFit.close() : ScreenFit.open()));
    btnFullscreen.addEventListener('click', toggleFullscreen);
    btnClose.addEventListener('click', close);

    videoEl.addEventListener('play', () => { btnPlay.innerHTML = '&#10074;&#10074;'; showControls(); });
    videoEl.addEventListener('pause', () => { btnPlay.innerHTML = '&#9658;'; showControls(); });
    videoEl.addEventListener('ended', () => {
      if (currentIndex < playlist.length - 1) playAt(currentIndex + 1);
    });

    videoEl.addEventListener('loadedmetadata', () => {
      // Probe duration is authoritative (fragmented transcode streams often report
      // Infinity/NaN here); only fall back to this if the probe didn't give us one.
      if (!source.duration && isFinite(videoEl.duration)) {
        timeDurationEl.textContent = fmtTime(videoEl.duration);
        seekEl.max = String(Math.floor(videoEl.duration || 0));
      }
    });

    videoEl.addEventListener('error', () => {
      const err = videoEl.error;
      if (!err) return;
      const MESSAGES = {
        1: 'Playback was aborted.',
        2: 'Network error while loading this file.',
        3: source.mode === 'transcode'
          ? 'Transcoding this file failed (the ffmpeg stream could not be decoded).'
          : 'This file could not be decoded (unsupported codec or corrupt file).',
        4: 'This format is not supported by this browser.',
      };
      showError(MESSAGES[err.code] || `Playback error (code ${err.code}).`);
    });

    videoEl.addEventListener('timeupdate', () => {
      if (seeking) return;
      const t = absoluteTime();
      timeCurrentEl.textContent = fmtTime(t);
      seekEl.value = String(Math.floor(t));
    });

    seekEl.addEventListener('input', () => {
      seeking = true;
      timeCurrentEl.textContent = fmtTime(Number(seekEl.value));
    });
    seekEl.addEventListener('change', () => {
      seekTo(Number(seekEl.value));
      seeking = false;
    });

    volumeEl.addEventListener('input', () => {
      videoEl.volume = Number(volumeEl.value) / 100;
      videoEl.muted = false;
      btnMute.innerHTML = '&#128266;';
    });

    tapCatcher.addEventListener('click', () => {
      if (ScreenFit.isOpen()) return;
      if (controlBar.classList.contains('hidden')) showControls();
      else togglePlay();
    });

    ['mousemove', 'click', 'keydown'].forEach((evt) => {
      stage.addEventListener(evt, () => { if (!ScreenFit.isOpen()) showControls(); });
    });

    document.addEventListener('keydown', (e) => {
      if (document.getElementById('player-view').hidden) return;

      if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'GoBack') {
        if (ScreenFit.isOpen()) { ScreenFit.close(); e.preventDefault(); return; }
        if (isFullscreen()) { toggleFullscreen(); e.preventDefault(); return; }
        close();
        e.preventDefault();
        return;
      }

      const tag = document.activeElement && document.activeElement.tagName;
      const onControl = tag === 'INPUT' || tag === 'BUTTON';

      if (e.key === 'f' || e.key === 'F') { toggleFullscreen(); e.preventDefault(); return; }
      if (e.key === 'm' || e.key === 'M') { toggleMute(); e.preventDefault(); return; }
      if (e.key === 's' || e.key === 'S') {
        ScreenFit.isOpen() ? ScreenFit.close() : ScreenFit.open();
        e.preventDefault();
        return;
      }

      if (onControl || ScreenFit.isOpen()) return; // let native control/panel behavior handle it

      switch (e.key) {
        case ' ':
          togglePlay(); e.preventDefault(); break;
        case 'ArrowLeft':
          skip(-SKIP_SECONDS); e.preventDefault(); break;
        case 'ArrowRight':
          skip(SKIP_SECONDS); e.preventDefault(); break;
        case 'ArrowUp':
          videoEl.volume = Math.min(1, videoEl.volume + 0.05);
          volumeEl.value = String(Math.round(videoEl.volume * 100));
          e.preventDefault(); break;
        case 'ArrowDown':
          videoEl.volume = Math.max(0, videoEl.volume - 0.05);
          volumeEl.value = String(Math.round(videoEl.volume * 100));
          e.preventDefault(); break;
      }
    });
  }

  function init({ onClose: onCloseCb }) {
    onClose = onCloseCb;
    wireEvents();
  }

  return { init, load };
})();
