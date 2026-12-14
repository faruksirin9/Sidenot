// Yapışkan not penceresi: tek bir notu her zaman üstte gösterir, düzenlenebilir
(() => {
  Icons.hydrate();
  const $ = id => document.getElementById(id);
  const content = $('content');
  const SIZES = [5, 3, 2, 1];

  // tarayıcıda önizleme için yedek API
  const api = window.api || (() => {
    const demo = { tabs: [{ id: 't1', name: 'Unreal', color: '#f2b8d6', notes: [{ id: 'n1', t: Date.now(), text: 'Kuyruk testi\n[x] NQF filtreleri\n[ ] Kasa animasyonu\nDoküman: https://dev.epicgames.com\n```console\nstat unit\nr.ScreenPercentage 75\n```\nKomut: `showflag.collision 1`' }] }] };
    return {
      onStickyInit: cb => setTimeout(() => cb({ noteId: 'n1', data: demo }), 0),
      onData: () => {}, getSettings: async () => ({}), onSettings: () => {}, setSetting: (k, v) => { window.__lastSetting = v; },
      stickyUpdate: (id, p) => { window.__lastUpdate = p; }, stickyClose: () => {},
      stickyEditing: (id, on) => { (window.__editing = window.__editing || []).push(on); },
      onStickyLock: cb => { window.__lock = cb; }, onStickyDenied: cb => { window.__denied = cb; }, onStickyImage: () => {},
      openRef: () => {}, openLink: u => { window.__lastLink = u; },
      copyText: async t => { window.__lastCopy = t; return true; }
    };
  })();

  let noteId = null, data = null, ed = null, sendT = null, missed = false;   // missed: yazarken gelen değişiklik
  let space = 'personal', lockBy = null;   // ekip notu: başkası düzenliyorsa adı
  const team = () => space === 'company';
  const editingNow = () => !!(ed && ed.isFocused());

  function find() {
    for (const t of (data && data.tabs) || []) { const n = (t.notes || []).find(x => x.id === noteId); if (n) return { note: n, tab: t }; }
    return null;
  }

  let toastT;
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 1400); }
  async function copy(txt) { let ok = false; try { ok = await api.copyText(txt); } catch {} toast(ok ? 'Kopyalandı' : 'Kopyalanamadı'); }

  function push(note) {
    clearTimeout(sendT);
    sendT = setTimeout(() => api.stickyUpdate(noteId, { text: note.text }), 250);
  }

  function render() {
    const f = find();
    document.body.classList.toggle('missing', !f);
    if (!f) return;
    const { note, tab } = f;
    // notun kendi rengi ve yazı tipi varsa onlar, yoksa sekmenin rengi ve yapışkan not yazı tipi
    const col = KenarRender.hex6(note.bg) || KenarRender.tone(tab.color);
    document.body.style.background = col;
    document.body.style.setProperty('--paper', col);
    document.body.classList.toggle('on-dark', KenarRender.isDark(col));
    const ink = KenarRender.hex6(note.ink);
    document.body.classList.toggle('inked', !!ink);
    if (ink) document.body.style.setProperty('--ink', ink); else document.body.style.removeProperty('--ink');
    applyNoteFont();
    document.title = (note.text.split('\n')[0] || tab.name).slice(0, 60);
    if (editingNow()) return;
    document.body.classList.toggle('complete', KenarRender.isComplete(note));
    content.innerHTML = '';
    // not her zaman göründüğü gibi düzenlenir: tıklanan yere imleç, onay kutuları kutu olarak kalır
    ed = KenarEditor.create({
      text: note.text,
      historyKey: (team() ? 'sc:' : 's:') + note.id,
      placeholder: 'Yazmak için tıkla…',
      readOnly: !!lockBy,
      onBlocked: () => toast(lockBy + ' düzenliyor'),
      onFocus: () => { if (team()) api.stickyEditing(noteId, true); },
      onChange: (txt, kind) => {
        const f2 = find(); if (!f2) return;
        f2.note.text = txt;
        document.body.classList.toggle('complete', KenarRender.isComplete(f2.note));
        if (kind === 'toggle' && !editingNow()) { clearTimeout(sendT); api.stickyUpdate(noteId, { text: txt }); }   // tek tık: hemen
        else push(f2.note);
      },
      onBlur: () => {
        const f2 = find(); if (!f2) return;
        f2.note.text = ed.finalize();
        clearTimeout(sendT); api.stickyUpdate(noteId, { text: f2.note.text });
        if (team()) api.stickyEditing(noteId, false);
        document.title = (f2.note.text.split('\n')[0] || f2.tab.name).slice(0, 60);
        if (missed) { missed = false; setTimeout(render, 0); }   // yazarken gelenleri (resim vb.) şimdi çiz
      },
      openLink: url => api.openLink(url),
      copy
    });
    content.appendChild(ed.el);
    if (note.images && note.images.length) {
      const size = (note.size >= 0 && note.size < SIZES.length) ? note.size : 1;
      const grid = document.createElement('div');
      grid.className = 'grid' + (SIZES[size] === 1 ? ' single' : '');
      grid.style.gridTemplateColumns = `repeat(${SIZES[size]}, 1fr)`;
      note.images.forEach(name => {
        const src = 'kref://img/' + encodeURIComponent(name);
        const t = document.createElement('div'); t.className = 'thumb'; t.title = 'Büyük aç';
        const img = document.createElement('img'); img.alt = ''; img.draggable = false; img.loading = 'lazy'; img.dataset.name = name;
        img.onerror = () => t.classList.add('pending');            // ekip resmi henüz inmedi
        img.onload = () => t.classList.remove('pending');
        img.src = 'kref://thumb/' + encodeURIComponent(name);
        t.appendChild(img); t.onclick = () => api.openRef(src);
        grid.appendChild(t);
      });
      content.appendChild(grid);
    }
  }

  // üstteki kalem düğmesi: yazmaya başla (imleç sona)
  function edit() { if (ed) ed.focus('end'); }
  // yazının altındaki boşluğa tıklamak da yazmaya geçirir (imleç sona)
  content.addEventListener('mousedown', e => {
    if (e.target !== content || e.button !== 0 || !ed) return;
    e.preventDefault(); edit();
  });

  api.onStickyInit(({ noteId: id, data: d, space: sp }) => { noteId = id; data = d; space = sp === 'company' ? 'company' : 'personal'; render(); });
  // ekip notu: başkası düzenlerken salt okunur
  const applyLock = () => {
    document.body.classList.toggle('locked', !!lockBy);
    $('lockNote').textContent = lockBy ? lockBy + ' düzenliyor…' : '';
    if (ed) ed.setReadOnly(!!lockBy);
  };
  if (api.onStickyLock) api.onStickyLock(name => { lockBy = name || null; applyLock(); });
  // kilit alınamadı: yazılanlar kaydedilmedi
  if (api.onStickyDenied) api.onStickyDenied(by => { if (ed && ed.isFocused()) ed.blur(); toast(by + ' bu notu düzenliyor, yazdıkların kaydedilmedi'); });
  // ekip resmi indi: o resmi yeniden yükle
  if (api.onStickyImage) api.onStickyImage(name => {
    content.querySelectorAll('img[data-name]').forEach(img => { if (img.dataset.name === name) img.src = 'kref://thumb/' + encodeURIComponent(name) + '?r=' + Date.now(); });
  });
  api.onData(d => {
    if (!d || !Array.isArray(d.tabs)) return;
    // düzenlerken gelen güncelleme, yazılan metni ezmesin
    const mine = editingNow() && find();
    const keep = mine ? mine.note.text : null;
    if (mine) missed = true;
    data = d;
    if (keep !== null) { const f = find(); if (f) f.note.text = keep; }
    render();
  });

  // yazı tipi ve boyutu (⚙ menüsünden ya da buradaki A− / A+ ile; tüm yapışkan notlar ortak)
  let fonts = { ...KenarRender.FONT_DEFAULTS };
  function applyNoteFont() {
    const f = find();
    KenarRender.applyFont(document, (f && f.note.font) || fonts.stickyFamily, fonts.stickySize);
  }
  const applyFonts = s => {
    fonts = { ...KenarRender.FONT_DEFAULTS, ...((s && s.fonts) || {}) };
    applyNoteFont();
  };
  applyFonts(null);
  Promise.resolve(api.getSettings()).then(applyFonts).catch(() => {});
  api.onSettings(applyFonts);
  const step = d => {
    const size = Math.max(10, Math.min(28, fonts.stickySize + d));
    applyFonts({ fonts: { ...fonts, stickySize: size } });
    api.setSetting('fonts', { stickySize: size });
    toast(size + ' px');
  };
  $('smaller').onclick = () => step(-1);
  $('bigger').onclick = () => step(1);

  $('edit').onclick = () => edit();
  // madde: yazarken imlecin olduğu satır maddeye döner; yazmıyorsa sona yeni madde eklenir
  $('tasks').onmousedown = e => e.preventDefault();   // yazı kutusundan odak kaçmasın
  $('tasks').onclick = () => {
    if (!ed || lockBy) return;
    if (ed.isFocused()) ed.toggleTasks();
    else { ed.focus('end'); ed.addTask(); }
  };
  $('close').onclick = () => api.stickyClose();
})();
