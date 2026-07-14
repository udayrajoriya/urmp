// Library browsing: talks to /api/browse and renders the folder/file grid.
const Library = (() => {
  const gridEl = document.getElementById('lib-grid');
  const crumbsEl = document.getElementById('breadcrumbs');
  const statusEl = document.getElementById('lib-status');

  let currentPath = '';
  let currentFiles = [];
  let onFileChosen = null; // (file, siblingFiles, index) => void

  function iconFor(kind) {
    if (kind === 'video') return '&#127909;';
    if (kind === 'audio') return '&#127925;';
    return '&#128193;';
  }

  function formatSize(bytes) {
    if (!bytes) return '';
    const units = ['B', 'KB', 'MB', 'GB'];
    let i = 0;
    let n = bytes;
    while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
    return `${n.toFixed(n < 10 && i > 0 ? 1 : 0)} ${units[i]}`;
  }

  function renderBreadcrumbs(relPath) {
    crumbsEl.innerHTML = '';
    const rootBtn = document.createElement('button');
    rootBtn.type = 'button';
    rootBtn.textContent = 'Home';
    rootBtn.addEventListener('click', () => load(''));
    crumbsEl.appendChild(rootBtn);

    if (!relPath) return;
    const parts = relPath.split('/').filter(Boolean);
    let acc = '';
    for (const part of parts) {
      acc = acc ? `${acc}/${part}` : part;
      const sep = document.createElement('span');
      sep.className = 'sep';
      sep.textContent = ' / ';
      crumbsEl.appendChild(sep);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = part;
      const target = acc;
      btn.addEventListener('click', () => load(target));
      crumbsEl.appendChild(btn);
    }
  }

  function renderGrid(data) {
    gridEl.innerHTML = '';

    for (const dir of data.dirs) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'lib-item';
      item.setAttribute('role', 'listitem');
      item.innerHTML = `<span class="icon">&#128193;</span>
        <span class="meta"><span class="name">${escapeHtml(dir.name)}</span></span>`;
      item.addEventListener('click', () => load(dir.path));
      gridEl.appendChild(item);
    }

    data.files.forEach((file, index) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'lib-item';
      item.setAttribute('role', 'listitem');
      item.innerHTML = `<span class="icon">${iconFor(file.kind)}</span>
        <span class="meta">
          <span class="name">${escapeHtml(file.name)}</span>
          <span class="sub">${formatSize(file.size)}</span>
        </span>`;
      item.addEventListener('click', () => {
        if (onFileChosen) onFileChosen(file, currentFiles, index);
      });
      gridEl.appendChild(item);
    });

    if (!data.dirs.length && !data.files.length) {
      statusEl.hidden = false;
      statusEl.textContent = currentPath
        ? 'This folder is empty.'
        : 'No media found. Point MEDIA_DIR at a folder with video/audio files, or drop files into the "media" folder next to server.js.';
    } else {
      statusEl.hidden = true;
    }
  }

  function escapeHtml(str) {
    return str.replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  async function load(relPath) {
    statusEl.hidden = false;
    statusEl.textContent = 'Loading...';
    try {
      const res = await fetch(`/api/browse?path=${encodeURIComponent(relPath)}`);
      if (!res.ok) throw new Error('Failed to load folder');
      const data = await res.json();
      currentPath = data.path;
      currentFiles = data.files;
      renderBreadcrumbs(currentPath);
      renderGrid(data);
      const first = gridEl.querySelector('.lib-item');
      if (first) first.focus();
    } catch (err) {
      statusEl.hidden = false;
      statusEl.textContent = `Error: ${err.message}`;
    }
  }

  function getCurrentPath() { return currentPath; }
  function getCurrentFiles() { return currentFiles; }

  function init({ onFile }) {
    onFileChosen = onFile;
    load('');
  }

  return { init, load, getCurrentPath, getCurrentFiles };
})();
