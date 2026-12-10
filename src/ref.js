// Resim penceresi: büyüt, küçült, kaydır
(() => {
  Icons.hydrate();
  const $ = id => document.getElementById(id);
  const stage = $('stage'), img = $('img'), pct = $('pct');
  const api = window.api || {
    onRefState: cb => { const src = new URLSearchParams(location.search).get('src'); if (src) setTimeout(() => cb({ src }), 0); },
    refNatural() {}, refClose() {}
  };

  let s = 1, x = 0, y = 0, fitted = true, nw = 0, nh = 0;
  const MIN = 0.05, MAX = 20;

  function apply() {
    img.style.transform = `translate(${x}px,${y}px) scale(${s})`;
    pct.textContent = Math.round(s * 100) + '%';
  }
  function fit() {
    if (!nw) return;
    s = Math.min(innerWidth / nw, innerHeight / nh);
    x = (innerWidth - nw * s) / 2; y = (innerHeight - nh * s) / 2;
    fitted = true; apply();
  }
  // verilen ekran noktası sabit kalacak şekilde ölçek değiştir
  function zoomTo(ns, cx = innerWidth / 2, cy = innerHeight / 2) {
    ns = Math.min(MAX, Math.max(MIN, ns));
    x = cx - (cx - x) * (ns / s);
    y = cy - (cy - y) * (ns / s);
    s = ns; fitted = false; apply();
  }

  img.onload = () => { nw = img.naturalWidth; nh = img.naturalHeight; document.body.classList.remove('error'); api.refNatural(nw, nh); fit(); };
  img.onerror = () => document.body.classList.add('error');
  api.onRefState(v => { if (v && v.src) img.src = v.src; });
  addEventListener('resize', () => { if (fitted) fit(); });

  stage.addEventListener('wheel', e => { e.preventDefault(); zoomTo(s * Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); }, { passive: false });

  let pan = null;
  stage.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.button !== 1) return;
    pan = { px: e.clientX, py: e.clientY, x, y };
    stage.setPointerCapture(e.pointerId); stage.classList.add('panning');
  });
  stage.addEventListener('pointermove', e => {
    if (!pan) return;
    x = pan.x + e.clientX - pan.px; y = pan.y + e.clientY - pan.py; fitted = false; apply();
  });
  const endPan = () => { pan = null; stage.classList.remove('panning'); };
  stage.addEventListener('pointerup', endPan);
  stage.addEventListener('pointercancel', endPan);
  stage.addEventListener('dblclick', fit);

  $('in').onclick = () => zoomTo(s * 1.25);
  $('out').onclick = () => zoomTo(s / 1.25);
  $('fit').onclick = fit;
  pct.onclick = () => zoomTo(1);
  $('close').onclick = () => api.refClose();

  addEventListener('keydown', e => {
    if (e.key === 'Escape') api.refClose();
    else if (e.key === '+' || e.key === '=') zoomTo(s * 1.25);
    else if (e.key === '-') zoomTo(s / 1.25);
    else if (e.key === '0') fit();
    else if (e.key === '1') zoomTo(1);
  });
})();
