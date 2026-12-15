// Ljud: Sound-objekt (SoundId = rbxassetid://… eller https-länk). Spelas via <audio>; ljud i en del avtar med avståndet (RollOffMin/MaxDistance).
// Skript (Sound:Play/Stop, .Playing = true) och Sound-objekt med Playing = true delar samma kod.
const { assetSrc } = await import('./assets.js' + new URL(import.meta.url).search);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function createSounds(map, isPart, walk) {
  const active = new Set(), pending = new Set(), parentOf = new Map();
  const collect = list => walk(list, (n, par) => { if (n.cls === 'Sound') parentOf.set(n, par && isPart(par.cls) ? par : null); });
  collect(map.workspace); collect(map.startergui);
  const partOf = n => (n.__par && isPart(n.__par.cls) ? n.__par : parentOf.get(n) || null);
  function play(n) {
    const src = assetSrc(n.p.SoundId); if (!src) return;
    if (!n.audio || n.audio.__src !== src) {
      if (n.audio) n.audio.pause();
      const a = new Audio(src); a.__src = src; a.preload = 'auto'; a.crossOrigin = 'anonymous'; n.audio = a;
      a.addEventListener('ended', () => { active.delete(n); const s = n.__w && n.__w.sigs && n.__w.sigs.get('Ended'); if (s) s.fire(); });
      a.addEventListener('error', () => console.warn('Sound ' + n.p.SoundId + ' could not be loaded'));
    }
    const a = n.audio; a.loop = !!n.p.Looped; a.playbackRate = clamp(n.p.PlaybackSpeed || 1, 0.1, 4); a.volume = clamp(n.p.Volume * (window.__masterVol ?? 1), 0, 1);
    active.add(n);
    const r = a.play(); if (r && r.catch) r.catch(() => pending.add(n));      // webbläsaren kräver ett klick/tangent först
  }
  const retry = () => { for (const n of [...pending]) { pending.delete(n); if (n.audio && !n.destroyed) n.audio.play().catch(() => pending.add(n)); } };
  addEventListener('pointerdown', retry, true); addEventListener('keydown', retry, true);
  function tick(cam) {
    for (const n of active) {
      const a = n.audio; if (!a || n.destroyed || (a.paused && !pending.has(n))) { active.delete(n); continue; }
      const part = partOf(n); let g = 1;
      if (part) { const px = part.x - cam.x, py = part.y - cam.y, pz = part.z - cam.z, d = Math.sqrt(px * px + py * py + pz * pz), mn = n.p.RollOffMinDistance ?? 10, mx = Math.max(mn + 1, n.p.RollOffMaxDistance ?? 100); g = d <= mn ? 1 : d >= mx ? 0 : 1 - (d - mn) / (mx - mn); }
      a.volume = clamp(n.p.Volume * g * (window.__masterVol ?? 1), 0, 1);
    }
  }
  function refresh(n) {            // egenskap ändrad (Studio testläge / skript)
    if (!n.audio) { if (n.p.Playing) play(n); return; }
    n.audio.loop = !!n.p.Looped; n.audio.playbackRate = clamp(n.p.PlaybackSpeed || 1, 0.1, 4);
    if (assetSrc(n.p.SoundId) !== n.audio.__src) { const was = !n.audio.paused; n.audio.pause(); n.audio = null; if (was || n.p.Playing) play(n); }
    else if (n.p.Playing && n.audio.paused) play(n); else if (!n.p.Playing && !n.audio.paused && !n.__script) n.audio.pause();
  }
  function startAll() { for (const n of parentOf.keys()) if (n.p.Playing) play(n); }
  function stopAll() { for (const n of [...active]) { if (n.audio) n.audio.pause(); } active.clear(); }
  return { play, tick, refresh, startAll, stopAll };
}
