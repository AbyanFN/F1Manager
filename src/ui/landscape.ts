// Shared by the standalone career preview and the full game.
export const portrait = window.matchMedia('(orientation: portrait)');
const gate = document.createElement('dialog');
gate.setAttribute('aria-labelledby', 'rotate-title');
gate.style.cssText = 'position:fixed;inset:0;margin:0;width:100%;height:100%;max-width:none;max-height:none;padding:0;border:0;background:#0c1320;color:white';
gate.innerHTML = `<div style="height:100%;display:grid;place-content:center;text-align:center;padding:24px;font:16px system-ui;background:radial-gradient(ellipse at center,#15364c,transparent 70%)">
  <svg style="margin:auto" width="120" height="120" viewBox="0 0 120 120" fill="none" stroke="#59e2ff" stroke-width="4" stroke-linecap="round">
    <rect x="12" y="46" width="96" height="54" rx="10"/><path d="M99 66v14M30 32Q58 -4 91 32m-16 0h16V16" stroke-linejoin="round"/>
  </svg>
  <strong id="rotate-title" style="font:italic 900 26px Arial;margin:16px 0 10px">PUTAR LAYAR</strong>
  <div style="color:#c1d2df">Game hanya bisa dimainkan<br>dalam posisi landscape.</div>
</div>`;
document.body.append(gate);
gate.oncancel = event => event.preventDefault();
gate.onkeydown = event => event.stopPropagation();
function syncOrientation() {
  if (portrait.matches && !gate.open) gate.showModal();
  if (!portrait.matches && gate.open) gate.close();
}
portrait.addEventListener('change', syncOrientation);
syncOrientation();
