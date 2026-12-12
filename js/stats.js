// Prestandastatistik som i Roblox Studio (Ctrl+Shift+F7 / Shift+F5): FPS, ping, GPU, CPU, minne, draw calls.
// mode: 0 = av, 1 = enkel (bara FPS), 2 = detaljerad (hela sammanfattningen).
const FONT = '11px Consolas,Menlo,monospace';

export function createStats(o) {
  let mode = 0, acc = 0, frames = 0, fps = 0, ft = 0;
  const el = document.createElement('div');
  Object.assign(el.style, { position: 'fixed', top: '60px', right: '10px', color: '#fff', font: FONT, background: 'rgba(25,27,29,.6)', padding: '8px 12px', borderRadius: '8px', zIndex: 21, whiteSpace: 'pre', pointerEvents: 'none', display: 'none', lineHeight: '1.45' });
  document.body.appendChild(el);

  let gpu = '';
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
    const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) gpu = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '').replace(/\s*\(.*?\)\s*/g, ' ').trim();
    else if (gl) gpu = String(gl.getParameter(gl.RENDERER) || '');
  } catch (e) { }
  const cores = navigator.hardwareConcurrency || 1;

  const heap = () => { try { if (performance.memory) return Math.round(performance.memory.usedJSHeapSize / 1048576) + ' MB'; } catch (e) { } return 'N/A'; };

  function tick(dt) {
    frames++; acc += dt; ft += dt;
    if (ft >= 0.25) { fps = Math.round(frames / acc); frames = 0; acc = 0; ft = 0; }
    if (mode === 0) return;
    if (mode === 1) { el.textContent = fps + ' FPS'; return; }
    const info = o.renderer.info || { render: {} };
    const ping = o.getPing ? o.getPing() : null;
    const players = o.getPlayerCount ? o.getPlayerCount() : 1;
    const lines = [
      'FPS: ' + fps + '   Frame: ' + (fps > 0 ? (1000 / Math.max(1, fps)).toFixed(1) : '-') + ' ms',
      'Ping: ' + (ping == null ? 'N/A' : Math.round(ping) + ' ms'),
      'GPU: ' + (gpu || 'N/A'),
      'CPU: ' + cores + ' threads   Memory: ' + heap(),
      'Draw calls: ' + (info.render.calls || 0) + '   Triangles: ' + (info.render.triangles || 0).toLocaleString('en-US'),
      'Geometries: ' + (info.memory ? info.memory.geometries : 0) + '   Textures: ' + (info.memory ? info.memory.textures : 0),
      'Players: ' + players,
    ];
    el.textContent = lines.join('\n');
  }
  function setMode(m) {
    mode = m | 0;
    el.style.display = mode > 0 ? 'block' : 'none';
  }
  return { tick, setMode, getMode: () => mode, gpu: () => gpu, cores: () => cores };
}
