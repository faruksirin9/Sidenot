// Yapışkan not penceresi: tek bir notu her zaman üstte gösterir, düzenlenebilir
(() => {
  Icons.hydrate();
  const $ = id => document.getElementById(id);
  const content = $('content');
  const SIZES = [5, 3, 2, 1];
  const TASK_RE = KenarRender.TASK_RE;

  // tarayıcıda önizleme için yedek API
  const api = window.api || (() => {
    const demo = { tabs: [{ id: 't1', name: 'Unreal', color: '#f2b8d6', notes: [{ id: 'n1', t: Date.now(), text: 'Kuyruk testi\n[x] NQF filtreleri\n[ ] Kasa animasyonu\nDoküman: https://dev.epicgames.com\n```console\nstat unit\nr.ScreenPercentage 75\n```\nKomut: `showflag.collision 1`' }] }] };
    return {
      onStickyInit: cb => setTimeout(() => cb({ noteId: 'n1', data: demo }), 0),
      onData: () => {}, getSettings: async () => ({}), onSettings: () => {}, setSetting: (k, v) => { window.__lastSetting = v; },
      stickyUpdate: (id, p) => { window.__lastUpdate = p; }, stickyClose: () => {},
      openRef: () => {}, openLink: u => { window.__lastLink = u; },
      copyText: async t => { window.__lastCopy = t; return true; }
    };
  })();

  let noteId = null, data = null, editingTa = null, sendT = null;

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
    document.body.classList.toggle('on-dark', KenarRender.isDark(col));
    const ink = KenarRender.hex6(note.ink);
    document.body.classList.toggle('inked', !!ink);
    if (ink) document.body.style.setProperty('--ink', ink); else document.body.style.removeProperty('--ink');
    applyNoteFont();
    document.title = (note.text.split('\n')[0] || tab.name).slice(0, 60);
    if (editingTa) return;
    content.innerHTML = '';
    content.appendChild(KenarRender.render(note, {
      emptyHint: 'Yazmak için tıkla…',
      onEdit: pos => edit(pos),
      onToggle: txt => { note.text = txt; push(note); },
      onAddTask: (txt, pos) => { note.text = txt; push(note); edit(pos); },
      openLink: url => api.openLink(url),
      copy
    }));
    if (note.images && note.images.length) {
      const size = (note.size >= 0 && note.size < SIZES.length) ? note.size : 1;
      const grid = document.createElement('div');
      grid.className = 'grid' + (SIZES[size] === 1 ? ' single' : '');
      grid.style.gridTemplateColumns = `repeat(${SIZES[size]}, 1fr)`;
      note.images.forEach(name => {
        const src = 'kref://img/' + encodeURIComponent(name);
        const t = document.createElement('div'); t.className = 'thumb'; t.title = 'Büyük aç';
        const img = document.createElement('img'); img.src = 'kref://thumb/' + encodeURIComponent(name); img.alt = ''; img.draggable = false; img.loading = 'lazy';
        t.appendChild(img); t.onclick = () => api.openRef(src);
        grid.appendChild(t);
      });
      content.appendChild(grid);
    }
  }

  function edit(caretPos) {
    const f = find(); if (!f || editingTa) return;
    const { note } = f;
    content.innerHTML = '';
    const ta = document.createElement('textarea');
    ta.value = note.text; ta.spellcheck = false; ta.placeholder = 'Bir şeyler yaz…  [ ] = yapılacak · ``` = kod bloğu';
    const grow = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
    ta.oninput = () => { note.text = ta.value; grow(); push(note); };
    ta.onkeydown = e => {
      if (e.key === 'Escape') { e.preventDefault(); ta.blur(); return; }
      if (e.key === 'Enter' && !e.shiftKey) {
        const before = ta.value.slice(0, ta.selectionStart), cur = before.split('\n').pop();
        if (TASK_RE.test(cur)) {
          e.preventDefault();
          if (/^\s*\[[ xX]\]\s*$/.test(cur)) ta.value = before.slice(0, before.length - cur.length) + ta.value.slice(ta.selectionStart);
          else { const pos = ta.selectionStart; ta.value = ta.value.slice(0, pos) + '\n[ ] ' + ta.value.slice(pos); ta.selectionStart = ta.selectionEnd = pos + 5; }
          ta.oninput();
        }
      }
    };
    ta.onblur = () => {
      editingTa = null;
      note.text = KenarRender.dropEmptyTasks(note.text);
      clearTimeout(sendT); api.stickyUpdate(noteId, { text: note.text });
      render();
    };
    editingTa = ta;
    content.appendChild(ta);
    grow(); ta.focus(); ta.selectionStart = ta.selectionEnd = (typeof caretPos === 'number' ? caretPos : ta.value.length);
  }

  api.onStickyInit(({ noteId: id, data: d }) => { noteId = id; data = d; render(); });
  api.onData(d => {
    if (!d || !Array.isArray(d.tabs)) return;
    // düzenlerken gelen güncelleme, yazılan metni ezmesin
    const mine = editingTa && find();
    const keep = mine ? mine.note.text : null;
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
    if (editingTa) { editingTa.style.height = 'auto'; editingTa.style.height = editingTa.scrollHeight + 'px'; }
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
  $('close').onclick = () => api.stickyClose();
})();
