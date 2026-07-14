const express = require('express');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { probe, spawnTranscode } = require('./transcode');

const PORT = process.env.PORT || 8080;
const MEDIA_ROOT = path.resolve(process.env.MEDIA_DIR || path.join(__dirname, 'media'));

const VIDEO_EXT = new Set(['.mp4', '.webm', '.ogv', '.ogg', '.mkv', '.mov', '.m4v', '.avi']);
const AUDIO_EXT = new Set(['.mp3', '.wav', '.flac', '.m4a', '.aac', '.oga', '.wma']);
const SUB_EXT = new Set(['.vtt', '.srt']);
const MEDIA_EXT = new Set([...VIDEO_EXT, ...AUDIO_EXT]);

if (!fs.existsSync(MEDIA_ROOT)) {
  fs.mkdirSync(MEDIA_ROOT, { recursive: true });
  console.log(`Created media directory at ${MEDIA_ROOT}`);
}

const app = express();

// Resolve a client-supplied relative path safely inside MEDIA_ROOT.
function resolveSafe(relPath) {
  const clean = path.normalize(path.join('/', relPath || '')).replace(/^\/+/, '');
  const full = path.join(MEDIA_ROOT, clean);
  if (full !== MEDIA_ROOT && !full.startsWith(MEDIA_ROOT + path.sep)) {
    return null;
  }
  return full;
}

function kindForExt(ext) {
  if (VIDEO_EXT.has(ext)) return 'video';
  if (AUDIO_EXT.has(ext)) return 'audio';
  return null;
}

// List a directory: subfolders + playable media files (with sidecar subtitle info).
app.get('/api/browse', async (req, res) => {
  const rel = typeof req.query.path === 'string' ? req.query.path : '';
  const dirPath = resolveSafe(rel);
  if (!dirPath) return res.status(400).json({ error: 'Invalid path' });

  let entries;
  try {
    entries = await fsp.readdir(dirPath, { withFileTypes: true });
  } catch (err) {
    return res.status(404).json({ error: 'Directory not found' });
  }

  const dirs = [];
  const files = [];
  const basenames = new Set(entries.map((e) => e.name));

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const entryRel = path.posix.join(rel.replace(/\\/g, '/'), entry.name);

    if (entry.isDirectory()) {
      dirs.push({ name: entry.name, path: entryRel });
      continue;
    }

    const ext = path.extname(entry.name).toLowerCase();
    const kind = kindForExt(ext);
    if (!kind) continue;

    const base = entry.name.slice(0, -ext.length);
    let subtitle = null;
    if (basenames.has(base + '.vtt')) {
      subtitle = path.posix.join(rel.replace(/\\/g, '/'), base + '.vtt');
    } else if (basenames.has(base + '.srt')) {
      subtitle = path.posix.join(rel.replace(/\\/g, '/'), base + '.srt');
    }

    let size = 0;
    try {
      size = (await fsp.stat(path.join(dirPath, entry.name))).size;
    } catch {}

    files.push({ name: entry.name, path: entryRel, kind, ext, size, subtitle });
  }

  dirs.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  res.json({
    root: MEDIA_ROOT,
    path: rel.replace(/\\/g, '/'),
    dirs,
    files,
  });
});

// Serve subtitles, converting .srt to .vtt on the fly (browsers only support WebVTT natively).
app.get('/api/subtitle', async (req, res) => {
  const rel = typeof req.query.path === 'string' ? req.query.path : '';
  const filePath = resolveSafe(rel);
  const ext = path.extname(rel).toLowerCase();
  if (!filePath || !SUB_EXT.has(ext)) return res.status(400).end('Invalid subtitle path');

  let raw;
  try {
    raw = await fsp.readFile(filePath, 'utf8');
  } catch {
    return res.status(404).end('Subtitle not found');
  }

  res.type('text/vtt');
  if (ext === '.vtt') {
    return res.send(raw);
  }

  // Minimal SRT -> WebVTT conversion: strip BOM, fix numeric IDs, swap comma to dot in timestamps.
  const body = raw
    .replace(/^﻿/, '')
    .replace(/\r+\n/g, '\n')
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
  res.send('WEBVTT\n\n' + body);
});

// Report whether a file's codecs are natively playable, so the client knows whether
// to stream it directly or fall back to /api/transcode.
app.get('/api/probe', async (req, res) => {
  const rel = typeof req.query.path === 'string' ? req.query.path : '';
  const filePath = resolveSafe(rel);
  if (!filePath) return res.status(400).json({ error: 'Invalid path' });

  try {
    const result = await probe(filePath);
    res.json(result);
  } catch (err) {
    console.error('[probe] failed for', rel, err.message);
    res.status(500).json({ error: 'Probe failed' });
  }
});

// Transcode/remux a file on the fly for browsers that can't decode its native codecs,
// starting at `t` seconds. Only the streams that actually need conversion are re-encoded.
app.get('/api/transcode', async (req, res) => {
  const rel = typeof req.query.path === 'string' ? req.query.path : '';
  const filePath = resolveSafe(rel);
  if (!filePath) return res.status(400).end('Invalid path');

  const startSeconds = Math.max(0, parseFloat(req.query.t) || 0);

  let probeResult;
  try {
    probeResult = await probe(filePath);
  } catch (err) {
    console.error('[transcode] probe failed for', rel, err.message);
    return res.status(500).end('Probe failed');
  }

  const proc = spawnTranscode(filePath, startSeconds, probeResult);

  res.writeHead(200, {
    'Content-Type': 'video/mp4',
    'Cache-Control': 'no-store',
  });

  proc.stdout.pipe(res);

  proc.on('error', () => {
    if (!res.headersSent) res.status(500).end('Transcode failed');
  });
  proc.on('exit', (code) => {
    if (code && code !== 255) console.error(`[transcode] ffmpeg exited with code ${code} for ${rel}`);
  });

  const cleanup = () => {
    if (!proc.killed) proc.kill('SIGKILL');
  };
  req.on('close', cleanup);
  res.on('close', cleanup);
});

// Stream media with Range support (needed for seeking) directly from MEDIA_ROOT.
app.use('/media', express.static(MEDIA_ROOT, {
  acceptRanges: true,
  setHeaders: (res, filePath) => {
    const ext = path.extname(filePath).toLowerCase();
    if (!MEDIA_EXT.has(ext) && !SUB_EXT.has(ext)) return;
    res.setHeader('Accept-Ranges', 'bytes');
  },
}));

app.use(express.static(path.join(__dirname, 'public')));

app.listen(PORT, () => {
  console.log(`Media player running at http://localhost:${PORT}`);
  console.log(`Serving media from ${MEDIA_ROOT}`);
});
