// Hızlı not penceresi
(() => {
  const chips = document.getElementById('chips'), ta = document.getElementById('text');
  let tabs = [], sel = null;

  function render() {
    chips.innerHTML = '';
    tabs.forEach(t => {
      const b = document.createElement('button');
      b.className = 'chip' + (t.id === sel ? ' on' : '');
      b.style.background = t.color; b.textContent = t.name; b.tabIndex = -1;
      b.onclick = () => { sel = t.id; render(); ta.focus(); };
      chips.appendChild(b);
    });
    const cur = tabs.find(t => t.id === sel);
    ta.style.background = cur ? cur.color : '#f2d64b';
  }

  window.api.onQuickOpen(data => {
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
