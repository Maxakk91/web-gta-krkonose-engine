import type { AudioSettings } from '../audio/settings';

/** Logo and titles use separate skip actions. Start from a Play gesture so
 * inline playback with sound is allowed. Never wait for a failed file. */
export function showTitleIntro(urls: URL[], settings: AudioSettings, done: () => void) {
  const dialog = document.createElement('dialog');
  dialog.className = 'title-intro';
  dialog.setAttribute('aria-label', 'Opening movie');
  const skip = document.createElement('button');
  skip.textContent = 'Skip';
  dialog.append(skip);
  document.body.append(dialog);
  let index = 0;
  function next() {
    const url = urls[index++];
    if (!url || document.hidden) {
      dialog.remove();
      done();
      return;
    }
    const movie = document.createElement('video');
    movie.playsInline = true;
    movie.muted = settings.muted || settings.master === 0;
    movie.volume = settings.master;
    const timeout = setTimeout(() => dialog.close(), 10000);
    movie.onplaying = () => clearTimeout(timeout);
    const advance = () => { if (movie.isConnected) dialog.close(); };
    movie.onerror = movie.onended = movie.onclick = skip.onclick = advance;
    dialog.onclose = () => {
      clearTimeout(timeout);
      movie.remove();
      movie.pause();
      movie.removeAttribute('src');
      movie.load();
      next();
    };
    dialog.prepend(movie);
    dialog.showModal();
    movie.src = url.href;
    void movie.play().catch(advance);
  }
  next();
  return dialog;
}
