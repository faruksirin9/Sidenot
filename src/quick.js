// Hızlı not penceresi
(() => {
  const chips = document.getElementById('chips'), ta = document.getElementById('text');
  let tabs = [], sel = null;

  function render() {
    chips.innerHTML = '';
    tabs.forEach(t => {
      const b = document.createElement('button');
      b.className = 'chip' + (t.id === sel ? ' on' : '');
      const dot = document.createElement('i'); dot.style.background = window.KenarRender ? KenarRender.tone(t.color) : t.color;
      b.append(dot, document.createTextNode(t.name)); b.tabIndex = -1;
      b.onclick = () => { sel = t.id; render(); ta.focus(); };
      chips.appendChild(b);
    });
  }

  // tema: panelle aynı (gece / açık / sistem)
  const mq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
  let theme = 'night', custom = null;
  const QUICK_VARS = ['--panel', '--side', '--card', '--line', '--text', '--muted', '--accent', '--accent-text', '--kbd', '--shadow'];
  function applyTheme() {
    QUICK_VARS.forEach(k => document.body.style.removeProperty(k));
    if (theme === 'custom' && window.KenarRender) {
      const { vars, dark } = KenarRender.themeVars({ ...KenarRender.THEME_PRESETS['Grafit'], ...(custom || {}) });
      document.body.classList.toggle('theme-light', !dark);
      document.body.classList.toggle('theme-night', dark);
      QUICK_VARS.forEach(k => { if (vars[k]) document.body.style.setProperty(k, vars[k]); });
      return;
    }
    const t = theme === 'system' ? (mq && !mq.matches ? 'light' : 'night') : (theme === 'light' ? 'light' : 'night');
    document.body.classList.toggle('theme-light', t === 'light');
    document.body.classList.toggle('theme-night', t === 'night');
  }
  if (mq && mq.addEventListener) mq.addEventListener('change', applyTheme);

  window.api.onQuickOpen((data, th, ct) => {
    if (th) { theme = th; custom = ct || null; applyTheme(); }
    tabs = (data && data.tabs) || [];
    if (!tabs.find(t => t.id === sel)) sel = (data && tabs.find(t => t.id === data.active) ? data.active : (tabs[0] && tabs[0].id));
    ta.value = ''; render();
    setTimeout(() => ta.focus(), 30);
  });

  ta.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); window.api.quickAdd(sel, ta.value); ta.value = ''; }
    else if (e.key === 'Escape') { e.preventDefault(); window.api.quickClose(); }
    else if (e.key === 'Tab' && tabs.length) {
      e.preventDefault();
      const i = tabs.findIndex(t => t.id === sel);
      sel = tabs[(i + (e.shiftKey ? -1 : 1) + tabs.length) % tabs.length].id; render();
    }
  });
})();
