const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');

const IS_WIN = process.platform === 'win32';
const EXE = IS_WIN ? '.exe' : '';

// Codecs the target browsers can decode natively without our help.
const SAFE_VIDEO_CODECS = new Set(['h264', 'vp8', 'vp9', 'av1']);
const SAFE_AUDIO_CODECS = new Set(['aac', 'mp3', 'opus', 'vorbis', 'flac']);

function findBundledBuild(binName) {
  let entries;
  try {
    entries = fs.readdirSync(__dirname, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^ffmpeg-/i.test(entry.name)) continue;
    const candidate = path.join(__dirname, entry.name, 'bin', binName + EXE);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function resolveBinary(envVar, binName) {
  if (process.env[envVar] && fs.existsSync(process.env[envVar])) return process.env[envVar];
  const bundled = findBundledBuild(binName);
  if (bundled) return bundled;
  return binName + EXE; // fall back to PATH lookup
}

const FFMPEG_BIN = resolveBinary('FFMPEG_PATH', 'ffmpeg');
const FFPROBE_BIN = resolveBinary('FFPROBE_PATH', 'ffprobe');

console.log(`Using ffmpeg: ${FFMPEG_BIN}`);
console.log(`Using ffprobe: ${FFPROBE_BIN}`);

// path+mtime+size -> probe result, so re-opening the same file skips ffprobe.
const probeCache = new Map();

function probe(filePath) {
  return new Promise((resolve, reject) => {
    let stat;
    try {
      stat = fs.statSync(filePath);
    } catch (err) {
      return reject(err);
    }
    const cacheKey = `${filePath}:${stat.mtimeMs}:${stat.size}`;
    if (probeCache.has(cacheKey)) return resolve(probeCache.get(cacheKey));

    const args = ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', filePath];
    execFile(FFPROBE_BIN, args, { maxBuffer: 10 * 1024 * 1024 }, (err, stdout) => {
      if (err) return reject(err);
      let data;
      try {
        data = JSON.parse(stdout);
      } catch (parseErr) {
        return reject(parseErr);
      }

      const streams = data.streams || [];
      const videoStream = streams.find((s) => s.codec_type === 'video');
      const audioStream = streams.find((s) => s.codec_type === 'audio');

      const video = videoStream ? { codec: videoStream.codec_name, width: videoStream.width, height: videoStream.height } : null;
      const audio = audioStream ? { codec: audioStream.codec_name } : null;

      const videoOk = !video || SAFE_VIDEO_CODECS.has(video.codec);
      const audioOk = !audio || SAFE_AUDIO_CODECS.has(audio.codec);

      const result = {
        video,
        audio,
        duration: parseFloat(data.format && data.format.duration) || 0,
        playableDirectly: videoOk && audioOk,
      };
      probeCache.set(cacheKey, result);
      resolve(result);
    });
  });
}

// Spawn ffmpeg to transcode (only the streams that actually need it) starting at
// `startSeconds`, streaming fragmented MP4 to stdout so playback can begin immediately.
function spawnTranscode(filePath, startSeconds, probeResult) {
  const args = [];
  if (startSeconds > 0) args.push('-ss', String(startSeconds));
  args.push('-i', filePath);

  // Explicitly map only the video/audio streams we probed. Without this, ffmpeg's
  // default stream selection carries over subtitle/attachment/data streams from the
  // source container (e.g. embedded SRT/ASS tracks in an mkv), which can be
  // incompatible with the MP4 output and abort the whole mux.
  if (probeResult.video) {
    args.push('-map', '0:v:0');
    if (SAFE_VIDEO_CODECS.has(probeResult.video.codec)) {
      args.push('-c:v', 'copy');
    } else {
      args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p');
    }
  } else {
    args.push('-vn');
  }

  if (probeResult.audio) {
    args.push('-map', '0:a:0');
    if (SAFE_AUDIO_CODECS.has(probeResult.audio.codec) && probeResult.audio.codec !== 'flac') {
      args.push('-c:a', 'copy');
    } else {
      args.push('-c:a', 'aac', '-b:a', '192k');
    }
  } else {
    args.push('-an');
  }

  args.push(
    '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
    '-f', 'mp4',
    'pipe:1'
  );

  const proc = spawn(FFMPEG_BIN, args);
  proc.stderr.on('data', () => {}); // drained to prevent backpressure blocking ffmpeg; errors surface via exit code
  proc.on('error', (err) => console.error('[transcode] failed to start ffmpeg:', err.message));
  return proc;
}

module.exports = { probe, spawnTranscode, SAFE_VIDEO_CODECS, SAFE_AUDIO_CODECS };
