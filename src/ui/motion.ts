const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const running = new WeakMap<HTMLElement, Animation>();

// Keep input synchronous. Rapid taps replace the previous effect on that element.
function play(el: HTMLElement, frames: Keyframe[], duration: number) {
  if (reducedMotion.matches || !el.animate) return;
  running.get(el)?.cancel();
  running.set(el, el.animate(frames, { duration, easing: 'cubic-bezier(.2,.7,.3,1)' }));
}

export function reveal(el: HTMLElement) {
  play(el, [{ opacity: 0.45, translate: '0 5px' }, { opacity: 1, translate: '0 0' }], 165);
}

export function installPressFeedback() {
  document.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLElement>('button:enabled, [role="button"]');
    if (!button || button.getAttribute('aria-disabled') === 'true') return;
    play(button, [{ scale: '1' }, { scale: '.966', offset: 0.36 }, { scale: '1' }], 165);
  }, { capture: true, passive: true });
}

// Resize the map backing store once, then animate only its visual bounds.
export function resizeMap(map: HTMLElement, update: () => void) {
  if (reducedMotion.matches) return update();
  const before = map.getBoundingClientRect();
  running.get(map)?.cancel();
  update();
  const after = map.getBoundingClientRect();
  if (!before.width || !before.height || !after.width || !after.height) return;
  const x = before.left - after.left;
  const y = before.top - after.top;
  play(map, [
    { transform: `translate(${x}px, ${y}px) scale(${before.width / after.width}, ${before.height / after.height})` },
    { transform: 'none' },
  ], 175);
}
