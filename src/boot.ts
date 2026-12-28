import { initErrorLogger, recordManualError } from './ui/bugReport';

initErrorLogger();

// Let the lightweight splash paint before evaluating Three.js and building the grid.
requestAnimationFrame(() => requestAnimationFrame(() => {
  import('./main').catch((error) => {
    recordManualError('Game startup failed', error);
    console.error('Game startup failed', error);
    document.getElementById('loading-label')!.textContent = 'Game gagal dimuat.';
    const retry = document.getElementById('loading-retry')!;
    retry.hidden = false;
    retry.onclick = () => location.reload();
  });
}));
