// App shell: switches between the library view and the player view.
(() => {
  const libraryView = document.getElementById('library-view');
  const playerView = document.getElementById('player-view');

  function showPlayer(file, siblings, index) {
    console.log('[app] opening', file.name, file);
    libraryView.hidden = true;
    playerView.hidden = false;
    Player.load(file, siblings, index);
  }

  function showLibrary() {
    playerView.hidden = true;
    libraryView.hidden = false;
  }

  document.addEventListener('DOMContentLoaded', () => {
    ScreenFit.init();
    Player.init({ onClose: showLibrary });
    Library.init({ onFile: showPlayer });
  });
})();
