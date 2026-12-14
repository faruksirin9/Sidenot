// Sidenote — pano penceresi: bir sekmenin notları üç sütunda (Yapılacak / Yapılıyor / Bitti).
// Kart = not. Bitti'ye taşınan kart tamamlanır (maddeleri işaretlenir), Bitti'den çıkarılan geri alınır.
// Kart tutulup sürüklenir; tıklanınca tıklanan yerde yazmaya başlanır (paneldeki gibi).
(() => {
  Icons.hydrate();
  const $ = id => document.getElementById(id);
  const R = window.KenarRender;
  const body = document.body;
  const COLS = [
    { key: 'todo', name: 'Yapılacak', empty: 'Kart yok', add: true },
    { key: 'doing', name: 'Yapılıyor', empty: 'Üzerinde çalışılan kartı buraya sürükle', add: true },
    { key: 'done', name: 'Bitti', empty: 'Biten kartlar burada görünür', add: false }
  ];
  const COLVAL = { todo: null, doing: 'doing', done: 'done' };
  const uid = () => Math.random().toString(36).slice(2, 10);
  const clone = o => JSON.parse(JSON.stringify(o));
  const COLV = v => (v === 'doing' || v === 'done' ? v : null);
  const hasOrd = o => typeof o.ord === 'number' && isFinite(o.ord);

  // ---------- değişiklikleri bir sekmeye uygula (panonun kendi kopyası; önizlemede ana sürecin yerine) ----------
  function newNote(op, t) {
    const n = { id: op.id, text: typeof op.text === 'string' ? op.text : '', pinned: op.pinned === true, t: Number(op.t) || t };
    if (op.done === true) n.done = true;
    if (COLV(op.col)) n.col = op.col;
    if (hasOrd(op)) n.ord = op.ord;
    for (const k of ['size', 'bg', 'ink', 'font', 'images', 'by']) if (op[k] !== undefined && op[k] !== null) n[k] = op[k];
    return n;
  }
  function patchNote(n, op, t) {
    let touched = false;
    if (typeof op.text === 'string' && op.text !== n.text) { n.text = op.text; touched = true; }
    if ('done' in op) {
      if (op.done === true) { if (!n.done) { n.done = true; touched = true; } }
      else if (n.done) { delete n.done; touched = true; }
    }
    if ('col' in op) { if (COLV(op.col)) n.col = op.col; else delete n.col; }
    if ('ord' in op) { if (hasOrd(op)) n.ord = op.ord; else delete n.ord; }
    if (touched) n.t = t;
  }
  function applyOps(tab, ops, t) {
    if (!tab) return;
    for (const op of ops) {
      const i = tab.notes.findIndex(n => n.id === op.id);
      if (op.add) { if (i < 0) tab.notes.push(newNote(op, t)); continue; }
      if (i < 0) continue;
      if (op.del) tab.notes.splice(i, 1); else patchNote(tab.notes[i], op, t);
    }
  }

  // ---------- ana süreç köprüsü (tarayıcıda açılırsa önizleme verisi) ----------
  const api = window.api && window.api.boardGet ? {
    get: () => window.api.boardGet(),
    onData: cb => window.api.onBoardData(cb),
    apply: (s, ops) => window.api.boardApply(s, ops),
    show: id => window.api.boardShow(id),
    sticky: id => window.api.boardSticky(id),
    reminder: (id, at) => window.api.boardReminder(id, at),
    chrome: c => window.api.boardChrome(c),
    editing: (id, on) => window.api.stickyEditing(id, on),
    onDenied: cb => window.api.onBoardDenied(cb),
    onImage: cb => window.api.onStickyImage(cb),
    getSettings: () => window.api.getSettings(),
    onSettings: cb => window.api.onSettings(cb),
    openRef: s => window.api.openRef(s),
    openLink: u => window.api.openLink(u),
    copyText: t => window.api.copyText(t)
  } : previewApi();

  function previewApi() {
    const now = Date.now();
    const P = window.__board = {
      data: {
        space: 'personal', tabId: 't1', ack: 0, locks: {}, team: null,
        tabs: [{ id: 't1', name: 'Sprint', color: '#86AED6', n: 6 }, { id: 't2', name: 'Fikirler', color: '#D9BA7A', n: 0 }],
        tab: { id: 't1', name: 'Sprint', color: '#86AED6', notes: [
          { id: 'a', text: 'Kuyruk navigasyonu\n[x] NQF filtreleri\n[ ] Kasa animasyonu\n[ ] Kuyruk sonu testi', pinned: false, t: now - 60000 },
          { id: 'b', text: 'Menü sesleri', pinned: false, t: now - 50000, col: 'doing', ord: 1 },
          { id: 'c', text: 'Bağ evi ışıkları\n[x] Gün ışığı\n[x] Gece ışıkları', pinned: false, t: now - 40000 },
          { id: 'd', text: 'Kapalı beta duyurusu', pinned: false, t: now - 30000, done: true },
          { id: 'e', text: 'Satış tezgâhı\n[ ] Fiyat etiketi\n[ ] İşçi ataması', pinned: false, t: now - 20000, col: 'doing', ord: 2 },
          { id: 'f', text: 'Ses seviyesi ayarı', pinned: false, t: now - 10000 }
        ] }
      },
      sent: [], editing: [], auto: true, cb: null
    };
    P.push = p => { if (p) P.data = p; if (P.cb) P.cb(clone(P.data)); };
    return {
      get: async () => clone(P.data),
      onData: cb => { P.cb = cb; },
      apply: (s, ops) => {
        P.sent.push({ seq: s, ops: clone(ops) });
        if (!P.auto) return;
        applyOps(P.data.tab, clone(ops), Date.now());   // ana süreç gibi uygula ve geri gönder
        P.data.ack = s;
        setTimeout(() => P.push(), 0);
      },
      show: id => { P.shown = id; },
      sticky: id => { P.sticky = id; },
      reminder: (id, at) => { P.reminderSet = [id, at]; P.data.reminders = { ...(P.data.reminders || {}) }; if (at) P.data.reminders[id] = at; else delete P.data.reminders[id]; setTimeout(() => P.push(), 0); },
      chrome: c => { P.chrome = c; },
      editing: (id, on) => { P.editing.push([id, on]); },
      onDenied: cb => { P.denied = cb; },
      onImage: cb => { P.image = cb; },
      getSettings: async () => ({ theme: 'night', fonts: {} }),
      onSettings: cb => { P.settings = cb; },
      openRef: s => { P.ref = s; },
      openLink: u => { P.link = u; },
      copyText: async t => { P.copied = t; return true; }
    };
  }

  // ---------- durum ----------
  let st = null;               // gösterilen hâl: ana süreçten gelen + henüz onaylanmamış değişiklikler
  let seq = 0, outbox = [];    // gönderilmiş, ana sürecin henüz uygulamadığı değişiklikler: [{ seq, ops, t }]
  let settings = {};
  const cards = new Map();     // not id → kart
  let editingId = null;
  let drag = null, pressing = null, renderQueued = false;
  let typing = null, typingT = null;
  const beforeDone = new Map(); // not id → "Bitti"ye taşınmadan önceki metin (geri çıkarınca dönebilmek için)
  // Elle dizilmemiş kartların yeri bu pencere açıkken sabit kalsın (yazınca yukarı zıplamasın).
  // Sütun değiştiren kart (ör. son maddesi işaretlendi) yeni sütununun en üstüne gelir.
  const seen = new Map();      // not id → { col, rank }
  let rankTop = 0;

  const team = () => !!st && st.space === 'company';
  const notes = () => (st && st.tab && st.tab.notes) || [];
  const noteById = id => notes().find(n => n.id === id) || null;
  const lockOf = id => (st && st.locks && st.locks[id]) || null;
  const colKey = n => (R.isComplete(n) ? 'done' : n.col === 'doing' ? 'doing' : 'todo');
  // sıra numarası yalnızca kartın yerleştirildiği sütunda geçerli
  const ordIn = (n, key) => hasOrd(n) && (COLV(n.col) || 'todo') === key;

  function rankNew(list, key) {
    const fresh = list.filter(n => { const s = seen.get(n.id); return !s || s.col !== key; });
    if (!fresh.length) return;
    // panelin sırasının tersiyle numarala: panelde en üstte olan en küçük (en üstte) numarayı alsın
    fresh.sort((a, b) => (!!a.pinned - !!b.pinned) || ((a.t || 0) - (b.t || 0)) || (a.id < b.id ? 1 : -1));
    for (const n of fresh) seen.set(n.id, { col: key, rank: --rankTop });
  }
  function sortNotes(list, key) {
    rankNew(list.filter(n => !ordIn(n, key)), key);
    return list.slice().sort((a, b) => {
      const ao = ordIn(a, key), bo = ordIn(b, key);
      if (ao !== bo) return ao ? 1 : -1;        // dizilmemişler (yeni gelenler) üstte
      if (ao) return (a.ord - b.ord) || (a.id < b.id ? -1 : 1);
      return seen.get(a.id).rank - seen.get(b.id).rank;
    });
  }

  // ---------- tema ----------
  const darkMq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
  let themeInline = [], themeSig = 0, themeCardV = null;
  function themeCard() {
    if (themeCardV === null) themeCardV = getComputedStyle(body).getPropertyValue('--card').trim();
    return themeCardV;
  }
  function hexOf(c) {
    const m = String(c || '').match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/);
    if (m) return '#' + [m[1], m[2], m[3]].map(v => (+v).toString(16).padStart(2, '0')).join('');
    return R.hex6(c) || null;
  }
  // pencere düğmelerinin (Windows) rengi üst çubuğa uysun
  function sendChrome() {
    const bar = getComputedStyle($('bar'));
    const c = { color: hexOf(bar.backgroundColor), symbol: hexOf(bar.color), bg: hexOf(getComputedStyle(body).backgroundColor) };
    if (c.color && c.symbol) api.chrome(c);
  }
  function applySettings(s) {
    if (s) settings = s;
    const theme = settings.theme || 'night';
    themeInline.forEach(k => body.style.removeProperty(k)); themeInline = [];
    if (theme === 'custom') {
      const { vars, dark } = R.themeVars({ ...R.THEME_PRESETS['Grafit'], ...(settings.customTheme || {}) });
      body.classList.toggle('theme-light', !dark); body.classList.toggle('theme-night', dark);
      for (const [k, v] of Object.entries(vars)) { body.style.setProperty(k, v); themeInline.push(k); }
    } else {
      const t = theme === 'system' ? (darkMq && !darkMq.matches ? 'light' : 'night') : (theme === 'light' ? 'light' : 'night');
      body.classList.toggle('theme-light', t === 'light'); body.classList.toggle('theme-night', t !== 'light');
    }
    const f = { ...R.FONT_DEFAULTS, ...(settings.fonts || {}) };
    R.applyFont(document, f.panelFamily, f.panelSize);
    themeCardV = null; themeSig++;
    sendChrome();
    render();
    requestAnimationFrame(() => clampCards([...cards.values()]));
  }

  // ---------- bildirim ----------
  let toastT = null, toastFn = null;
  function toast(msg, act, fn) {
    const t = $('toast');
    $('toastMsg').textContent = msg;
    $('toastAct').textContent = act || '';
    t.classList.toggle('has-act', !!act);
    toastFn = fn || null;
    t.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => { t.classList.remove('show'); toastFn = null; }, act ? 6000 : 1900);
  }
  $('toastAct').onclick = () => { const f = toastFn; toastFn = null; $('toast').classList.remove('show'); if (f) f(); };
  async function copy(txt) { let ok = false; try { ok = await api.copyText(txt); } catch {} toast(ok ? 'Kopyalandı' : 'Kopyalanamadı'); }

  // ---------- gönderme ----------
  function sendRaw(ops) {
    if (!ops.length) return;
    const s = ++seq;
    outbox.push({ seq: s, ops: clone(ops), t: Date.now() });
    api.apply(s, ops);
  }
  // önce burada uygula (anında görünsün), sonra ana sürece gönder
  function send(ops) {
    ops = ops.filter(o => o && Object.keys(o).length > 1);
    if (!ops.length || !st || !st.tab) return;
    applyOps(st.tab, clone(ops), Date.now());
    sendRaw(ops);
  }
  function queueTyping(op) {
    if (typing && typing.id !== op.id) flushTyping();
    typing = { ...(typing || {}), ...op };
    clearTimeout(typingT);
    typingT = setTimeout(flushTyping, 350);
  }
  function flushTyping() {
    clearTimeout(typingT); typingT = null;
    if (!typing) return;
    const op = typing; typing = null;
    sendRaw([op]);
  }
  // yazılan kartı bitir, bekleyenleri gönder (sekme değişirken, pencere kapanırken)
  function flushAll() {
    const c = editingId && cards.get(editingId);
    if (c && c.ed.isFocused()) c.ed.blur();
    flushTyping();
  }

  // ---------- veri geldi ----------
  function receive(p) {
    if (!p || typeof p !== 'object') return;
    if (st && p.tabId !== st.tabId) resetCards();   // başka sekmeye geçildi: önce eskide yazılanlar gitsin
    outbox = outbox.filter(o => o.seq > (p.ack || 0));
    const keepId = editingId, keep = keepId && noteById(keepId);
    const keepText = keep ? keep.text : null;       // yazarken gelen güncelleme yazılanı ezmesin
    st = p;
    if (st.tab) {
      st.tab.notes = Array.isArray(st.tab.notes) ? st.tab.notes : [];
      for (const o of outbox) applyOps(st.tab, clone(o.ops), o.t);
    }
    if (keepText !== null) { const n = noteById(keepId); if (n) n.text = keepText; }
    render();
  }
  function resetCards() {
    const c = editingId && cards.get(editingId);
    if (c && c.ed.isFocused()) c.ed.blur();
    flushTyping();
    for (const card of cards.values()) card.el.remove();
    cards.clear(); seen.clear(); beforeDone.clear(); editingId = null;
    for (const k of Object.keys(colEls)) if (colEls[k].ta) closeComposer(k, true);
  }

  // ---------- sütunlar ----------
  const colEls = {};
  function buildColumns() {
    const root = $('cols');
    for (const c of COLS) {
      const col = document.createElement('section'); col.className = 'col'; col.dataset.col = c.key;
      col.setAttribute('aria-label', c.name);
      const head = document.createElement('div'); head.className = 'col-head';
      const mark = document.createElement('span'); mark.className = 'mark';
      const name = document.createElement('span'); name.textContent = c.name;
      const count = document.createElement('span'); count.className = 'n'; count.textContent = '0';
      head.append(mark, name, count);
      const list = document.createElement('div'); list.className = 'list'; list.dataset.empty = c.empty;
      const foot = document.createElement('div'); foot.className = 'col-foot';
      let ta = null;
      if (c.add) {
        const add = document.createElement('button'); add.type = 'button'; add.className = 'add';
        add.innerHTML = Icons.svg('plus') + '<span>Kart ekle</span>';
        add.onclick = () => openComposer(c.key);
        const comp = document.createElement('div'); comp.className = 'composer';
        ta = document.createElement('textarea'); ta.rows = 2; ta.spellcheck = false;
        ta.placeholder = 'Kart için bir şey yaz…'; ta.setAttribute('aria-label', c.name + ' sütununa kart ekle');
        const row = document.createElement('div'); row.className = 'row';
        const ok = document.createElement('button'); ok.type = 'button'; ok.className = 'ok'; ok.textContent = 'Ekle';
        const x = document.createElement('button'); x.type = 'button'; x.className = 'x'; x.innerHTML = Icons.svg('x');
        x.title = 'Vazgeç (Esc)'; x.setAttribute('aria-label', 'Vazgeç');
        const hint = document.createElement('span'); hint.className = 'hint'; hint.textContent = 'Enter ekler · Shift+Enter alt satır';
        ok.onmousedown = x.onmousedown = e => e.preventDefault();   // yazı kutusundan odak kaçmasın
        ok.onclick = () => { submitComposer(c.key); ta.focus(); };
        x.onclick = () => closeComposer(c.key, true);
        row.append(ok, x, hint); comp.append(ta, row);
        foot.append(add, comp);
        wireComposer(c.key, ta);
      }
      col.append(head, list, foot);
      root.appendChild(col);
      colEls[c.key] = { root: col, list, count, ta };
    }
  }

  // ---------- kart ekleme ----------
  const grow = ta => { ta.style.height = 'auto'; ta.style.height = Math.min(240, ta.scrollHeight + 2) + 'px'; };
  function openComposer(key) {
    if (!st || !st.tab) return;
    for (const k of Object.keys(colEls)) if (k !== key && colEls[k].ta && colEls[k].root.classList.contains('adding')) closeComposer(k, false);
    const ce = colEls[key]; if (!ce || !ce.ta) return;
    ce.root.classList.add('adding');
    ce.ta.focus();
    grow(ce.ta);
    ce.list.scrollTop = ce.list.scrollHeight;
  }
  function closeComposer(key, discard) {
    const ce = colEls[key]; if (!ce || !ce.ta) return;
    if (!discard) submitComposer(key);
    ce.ta.value = '';
    ce.root.classList.remove('adding');
  }
  function submitComposer(key) {
    const ce = colEls[key];
    const text = ce.ta.value.replace(/\s+$/, '');
    if (!text.trim() || !st || !st.tab) return false;
    // yeni kart sütunun en altına (kart ekleme kutusunun olduğu yere)
    const ord = notes().filter(n => colKey(n) === key && ordIn(n, key)).reduce((m, n) => Math.max(m, n.ord), 0) + 1;
    send([{ id: uid(), add: true, text, ...(COLVAL[key] ? { col: COLVAL[key] } : {}), ord, tab: st.tabId }]);
    ce.ta.value = ''; grow(ce.ta);
    render();
    ce.list.scrollTop = ce.list.scrollHeight;
    return true;
  }
  function wireComposer(key, ta) {
    ta.addEventListener('input', () => grow(ta));
    ta.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submitComposer(key); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeComposer(key, true); }
    });
    // başka yere tıklanınca yazılan kart olarak eklenir; pencere arkaya geçince kutu açık kalır
    ta.addEventListener('blur', () => setTimeout(() => {
      if (!document.hasFocus() || document.activeElement === ta) return;
      if (colEls[key].root.classList.contains('adding')) closeComposer(key, false);
    }, 0));
  }

  // ---------- kartlar ----------
  const remOf = id => (st && st.reminders && st.reminders[id]) || 0;
  const sigOf = n => JSON.stringify([n.text, n.bg || '', n.ink || '', n.font || '', n.images || [], team() ? n.by || '' : '', lockOf(n.id) || '', remOf(n.id), themeSig]);

  function coverEl(n) {
    const name = n.images[0];
    const d = document.createElement('div'); d.className = 'cover'; d.title = 'Büyük aç';
    const img = document.createElement('img'); img.alt = ''; img.draggable = false; img.loading = 'lazy'; img.dataset.name = name;
    img.onerror = () => d.classList.add(team() ? 'pending' : 'broken');   // ekip resmi henüz inmemiş olabilir
    img.onload = () => d.classList.remove('pending', 'broken');
    img.src = 'kref://thumb/' + encodeURIComponent(name);
    d.appendChild(img);
    if (n.images.length > 1) { const m = document.createElement('span'); m.className = 'more'; m.textContent = '+' + (n.images.length - 1); d.appendChild(m); }
    return d;
  }
  function fillFoot(c, n) {
    c.foot.textContent = '';
    const s = R.taskStats(n.text);
    if (s.total) {
      const t = document.createElement('span'); t.className = 'tasks' + (s.done === s.total ? ' all' : '');
      t.innerHTML = Icons.svg('check'); t.append(`${s.done}/${s.total}`); t.title = `${s.done}/${s.total} madde tamam`;
      c.foot.appendChild(t);
    }
    const rem = remOf(n.id);
    if (rem) { const r = document.createElement('span'); r.className = 'rem'; r.title = 'Hatırlatıcı'; r.innerHTML = Icons.svg('bell'); r.append(R.fmtReminder(rem)); c.foot.appendChild(r); }
    if (team() && n.by) { const b = document.createElement('span'); b.className = 'by'; b.textContent = n.by; b.title = 'Son yazan: ' + n.by; c.foot.appendChild(b); }
  }
  function setDoneBtn(b, on) {
    if (!b) return;
    b.classList.toggle('on', on);
    const tip = on ? 'Tamamlandı · tıkla: tamamlanmadı yap' : 'Tamamlandı olarak işaretle';
    b.title = tip; b.setAttribute('aria-label', tip); b.setAttribute('aria-pressed', String(on));
  }
  function updateCard(c, n) {
    const on = R.isComplete(n);
    c.el.classList.toggle('complete', on);
    setDoneBtn(c.doneBtn, on);
  }
  function toolsEl(c) {
    const t = document.createElement('div'); t.className = 'tools';
    const mk = (icon, tip, fn, cls) => {
      const b = document.createElement('button'); b.type = 'button'; b.innerHTML = Icons.svg(icon);
      b.title = tip; b.setAttribute('aria-label', tip);
      if (cls) b.className = cls;
      b.addEventListener('mousedown', e => { e.preventDefault(); e.stopPropagation(); });   // sürükleme / odak başlamasın
      b.addEventListener('click', e => { e.stopPropagation(); fn(b); });
      t.appendChild(b); return b;
    };
    c.doneBtn = mk('done', '', () => toggleDone(c.id), 'done-btn');
    const bell = mk('bell', remOf(c.id) ? 'Hatırlatıcı: ' + R.fmtReminder(remOf(c.id)) : 'Hatırlatıcı kur', b => openRemMenu(c.id, b), 'bell' + (remOf(c.id) ? ' on' : ''));
    bell.setAttribute('aria-haspopup', 'dialog');
    mk('sticky', 'Yapışkan not olarak ekrana al', () => { flushAll(); api.sticky(c.id); });
    mk('trash', 'Sil', b => askDelete(c.id, b), 'del');
    return t;
  }
  function buildCard(n, sig) {
    const el = document.createElement('div');
    el.className = 'card'; el.dataset.id = n.id;
    const c = { id: n.id, el, sig, ed: null, bodyEl: null, foot: null, doneBtn: null, denied: false };
    const lk = lockOf(n.id);
    if (lk) {
      el.classList.add('locked');
      const b = document.createElement('div'); b.className = 'lock'; b.innerHTML = Icons.svg('pencil');
      b.append(lk + ' düzenliyor…'); el.appendChild(b);
    }
    if (n.images && n.images.length) el.appendChild(coverEl(n));
    const bodyEl = document.createElement('div'); bodyEl.className = 'card-body';
    c.ed = KenarEditor.create({
      text: n.text, preview: true, readOnly: !!lk,
      historyKey: (team() ? 'bc:' : 'b:') + n.id,
      placeholder: 'Boş kart',
      onBlocked: () => toast((lockOf(n.id) || 'Biri') + ' bu kartı düzenliyor'),
      onFocus: () => startEdit(c),
      onChange: (txt, kind) => edited(c, txt, kind),
      onBlur: () => endEdit(c),
      openLink: u => api.openLink(u),
      copy,
      onTag: tag => toggleTag(tag)
    });
    bodyEl.appendChild(c.ed.el); el.appendChild(bodyEl); c.bodyEl = bodyEl;
    const foot = document.createElement('div'); foot.className = 'card-foot'; el.appendChild(foot); c.foot = foot;
    el.appendChild(toolsEl(c));
    if (n.bg || n.ink || n.font) R.applyNoteVars(el, n, themeCard());
    fillFoot(c, n);
    updateCard(c, n);
    el.addEventListener('mousedown', e => press(e, c));
    return c;
  }
  function cardFor(n, fresh) {
    const old = cards.get(n.id);
    const sig = sigOf(n);
    if (old && old.sig === sig) { updateCard(old, n); return old; }
    const c = buildCard(n, sig);
    if (old && old.el.isConnected) old.el.replaceWith(c.el);
    cards.set(n.id, c);
    fresh.push(c);
    return c;
  }
  // uzun not kartta kısaltılır (önce hepsi ölçülür, sonra işaretlenir)
  function clampCards(list) {
    const hs = list.map(c => (c.bodyEl && c.el.isConnected ? c.bodyEl.scrollHeight : 0));
    list.forEach((c, i) => { if (c.bodyEl) c.bodyEl.classList.toggle('clamp', hs[i] > 320); });
  }

  // ---------- yazma ----------
  function startEdit(c) {
    // pencere yeniden öne gelince önizlemedeki kart odak alırsa yazmaya geçmesin
    if (c.ed.isPreview()) { setTimeout(() => c.ed.blur(), 0); return; }
    if (editingId && editingId !== c.id) { const o = cards.get(editingId); if (o && o.ed.isFocused()) o.ed.blur(); }
    editingId = c.id; c.denied = false;
    c.el.classList.add('editing');
    if (team()) api.editing(c.id, true);
  }
  function edited(c, txt, kind) {
    const n = noteById(c.id); if (!n) return;
    const op = { id: c.id, text: txt };
    if (n.done && R.taskStats(txt).total) op.done = false;   // maddeli notta "tamamlandı" maddelerden gelir
    applyOps(st.tab, [op], Date.now());
    const n2 = noteById(c.id);
    c.sig = sigOf(n2);
    fillFoot(c, n2); updateCard(c, n2); renderBar();
    if (c.denied) return;
    if (kind === 'toggle' && !c.ed.isFocused()) {   // önizlemede kutu işaretlendi: hemen gönder, kart sütun değiştirebilir
      flushTyping(); sendRaw([op]); render(); return;
    }
    queueTyping(op);
  }
  function endEdit(c) {
    if (editingId === c.id) editingId = null;
    c.el.classList.remove('editing');
    if (c.denied) { if (typing && typing.id === c.id) { typing = null; clearTimeout(typingT); } }
    else { c.ed.finalize(); flushTyping(); }   // boş maddeler ve sondaki boş satırlar temizlenir
    if (team()) api.editing(c.id, false);
    c.ed.setPreview(true);
    setTimeout(() => { render(); clampCards([c]); }, 0);
  }

  // ---------- tamamla / taşı / sil ----------
  function completionOp(n, on) {
    const op = { id: n.id };
    if (R.taskStats(n.text).total) {
      if (on) { beforeDone.set(n.id, n.text); op.text = R.setAllTasks(n.text, true); }
      else {
        const prev = beforeDone.get(n.id);
        op.text = prev && R.setAllTasks(prev, true) === n.text && prev !== n.text ? prev : R.setAllTasks(n.text, false);
        beforeDone.delete(n.id);
      }
      if (n.done) op.done = false;
    } else op.done = !!on;
    return op;
  }
  function toggleDone(id) {
    const lk = lockOf(id); if (lk) { toast(lk + ' bu kartı düzenliyor'); return; }
    const c = cards.get(id);
    if (c && c.ed.isFocused()) c.ed.blur();   // yazarken: önce yazılanı bitir
    const n = noteById(id); if (!n) return;
    send([completionOp(n, !R.isComplete(n))]);
    render();
  }
  function moveCard(id, to, order) {
    const n = noteById(id); if (!n) return;
    const from = colKey(n);
    const op = { id };
    if (to === 'done' && from !== 'done') Object.assign(op, completionOp(n, true));
    else if (from === 'done' && to !== 'done') Object.assign(op, completionOp(n, false));
    const ops = [op];
    // hedef sütunu baştan numarala: bırakılan sıra kalıcı olsun
    order.forEach((nid, i) => {
      const m = nid === id ? n : noteById(nid); if (!m) return;
      const o = nid === id ? op : { id: nid };
      if (COLV(m.col) !== COLVAL[to]) o.col = COLVAL[to];
      if (m.ord !== i + 1 || 'col' in o) o.ord = i + 1;
      if (o !== op) ops.push(o);
    });
    send(ops);
    render();
  }
  function askDelete(id, b) {
    if (b.classList.contains('sure')) { clearTimeout(b._t); deleteCard(id); return; }
    const lk = lockOf(id); if (lk) { toast(lk + ' bu kartı düzenliyor'); return; }
    b.classList.add('sure'); b.title = 'Silmek için tekrar tıkla'; b.setAttribute('aria-label', b.title);
    clearTimeout(b._t);
    b._t = setTimeout(() => { b.classList.remove('sure'); b.title = 'Sil'; b.setAttribute('aria-label', 'Sil'); }, 2600);
  }
  function deleteCard(id) {
    const lk = lockOf(id); if (lk) { toast(lk + ' bu kartı düzenliyor'); return; }
    const c = cards.get(id);
    if (c && c.ed.isFocused()) c.ed.blur();
    const n = noteById(id); if (!n || !st) return;
    const copyOf = clone(n), tabId = st.tabId;
    send([{ id, del: true }]);
    render();
    toast('Kart silindi', 'Geri al', () => {
      if (noteById(id) || !st || st.tabId !== tabId) return;
      send([{ ...copyOf, id, add: true, tab: tabId }]);
      render();
    });
  }

  // ---------- çizim ----------
  function renderBar() {
    const tab = st && st.tab;
    const info = st && (st.tabs || []).find(t => t.id === st.tabId);
    const name = (tab && tab.name) || (info && info.name) || 'Pano';
    $('tabName').textContent = name;
    $('tabDot').style.background = R.tone((tab && tab.color) || (info && info.color) || '#9AA6B8');
    $('spaceBadge').textContent = team() ? 'EKİP' : 'KİŞİSEL';
    body.classList.toggle('team', team());
    const all = tab ? notes() : [], done = all.filter(n => R.isComplete(n)).length;
    $('progBar').style.width = all.length ? (done / all.length * 100).toFixed(1) + '%' : '0';
    $('progText').textContent = all.length ? `${done}/${all.length} tamamlandı` : '';
    $('prog').style.display = all.length ? '' : 'none';
    $('net').textContent = team() && st.team && st.team.ready && !st.team.online ? 'Çevrimdışı · bağlanınca gönderilir' : '';
    document.title = 'Pano · ' + name;
  }
  function shownTab() {
    if (!st || !st.tab) return null;
    if (team() && st.team && !st.team.ready) return null;
    return st.tab;
  }
  // yazılan kart yerinden oynamasın: şu an önünde duran kartlardan sonuncusunun ardına
  function anchorIndex(list, els, fixed) {
    let at = 0;
    els.forEach((el, i) => { if (el.parentNode === list && (el.compareDocumentPosition(fixed) & Node.DOCUMENT_POSITION_FOLLOWING)) at = i + 1; });
    return at;
  }
  function placeCards(list, els, fixed) {
    const kids = list.children;
    if (kids.length === els.length && els.every((el, i) => kids[i] === el)) return;
    const want = new Set(els);
    for (const k of [...kids]) if (!want.has(k)) k.remove();
    if (fixed && fixed.parentNode === list) {
      const i = els.indexOf(fixed);
      for (let j = 0; j < i; j++) list.insertBefore(els[j], fixed);
      for (let j = i + 1; j < els.length; j++) list.appendChild(els[j]);
    } else for (const el of els) list.appendChild(el);
  }
  function render() {
    if (!st) return;
    if (drag || pressing) { renderQueued = true; return; }
    renderQueued = false;
    renderBar();
    const tab = shownTab();
    body.classList.toggle('missing', !tab);
    if (!tab) {
      let msg = 'Bu sekme artık yok. Yukarıdan başka bir sekme seç.';
      if (team() && st.team && !st.team.ready) msg = 'Ekip notlarına bağlı değilsin. Paneldeki ekip bölümünden bağlanabilirsin.';
      else if (team() && !(st.tabs || []).length) msg = 'Ekip notları yükleniyor…';
      $('emptyState').textContent = msg;
      for (const card of cards.values()) card.el.remove();
      cards.clear();
      return;
    }
    const ec = editingId ? cards.get(editingId) : null;
    const fixed = ec && ec.el.isConnected && ec.ed.isFocused() && noteById(editingId) ? ec.el : null;
    const fixedCol = fixed ? fixed.closest('.col').dataset.col : null;
    const groups = { todo: [], doing: [], done: [] };
    for (const n of tab.notes) { if (fixed && n.id === editingId) continue; groups[colKey(n)].push(n); }
    const live = new Set(), fresh = [];
    const filtering = !!(filter.q || filter.tags.size);
    for (const c of COLS) {
      const list = colEls[c.key].list;
      let shown = 0;
      const els = sortNotes(groups[c.key], c.key).map(n => {
        live.add(n.id);
        const card = cardFor(n, fresh), hide = filtering && !matches(n);
        card.el.classList.toggle('filtered', hide);
        if (!hide) shown++;
        return card.el;
      });
      if (c.key === fixedCol) { live.add(editingId); els.splice(anchorIndex(list, els, fixed), 0, fixed); shown++; }
      placeCards(list, els, c.key === fixedCol ? fixed : null);
      colEls[c.key].count.textContent = filtering ? `${shown}/${els.length}` : String(els.length);
      list.classList.toggle('none', filtering && !shown && els.length > 0);
    }
    renderTagbar(tab);
    for (const [id, card] of [...cards]) if (!live.has(id)) { cards.delete(id); card.el.remove(); }
    if (fresh.length) requestAnimationFrame(() => clampCards(fresh));
  }
  function flushRender() { if (renderQueued && !drag && !pressing) render(); }

  // ---------- tıklama ve sürükleme ----------
  function press(e, c) {
    if (e.button !== 0 || drag || pressing) return;
    if (e.target.closest('.tools')) return;
    const control = e.defaultPrevented;              // düzenleyici bir denetimi işledi (kutu, bağlantı, kopyala)
    const inText = c.ed.el.contains(e.target);
    if (c.ed.isFocused() && inText) return;          // yazarken: yazı seçimi, imleç
    if (!control) e.preventDefault();                // önizlemede yazı seçilmesin, sürükleme başlayabilsin
    const cover = e.target.closest('.cover');
    pressing = { c, x: e.clientX, y: e.clientY, control, inText, cover: cover ? cover.querySelector('img').dataset.name : null };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }
  function stopPress() { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); }
  function onMove(e) {
    if (!pressing) return;
    if (!drag) {
      if (Math.abs(e.clientX - pressing.x) + Math.abs(e.clientY - pressing.y) < 6) return;
      if (pressing.control || !startDrag(pressing)) { pressing = null; stopPress(); flushRender(); return; }
    }
    moveDrag(e.clientX, e.clientY);
  }
  function onUp(e) {
    stopPress();
    const p = pressing; pressing = null;
    if (drag) { endDrag(false); return; }
    flushRender();
    if (!p || p.control || e.button !== 0) return;
    const c = cards.get(p.c.id) || p.c;
    if (p.cover) { api.openRef('kref://img/' + encodeURIComponent(p.cover)); return; }
    const lk = lockOf(c.id);
    if (lk) { toast(lk + ' bu kartı düzenliyor'); return; }
    if (!c.ed.el.isConnected) return;
    if (p.inText) c.ed.focusAt(e.clientX, e.clientY); else c.ed.focus('end');
  }
  function startDrag(p) {
    const c = cards.get(p.c.id) === p.c ? p.c : null;
    if (!c || !c.el.isConnected) return false;
    const lk = lockOf(c.id);
    if (lk) { toast(lk + ' bu kartı düzenliyor'); return false; }
    const ae = document.activeElement;
    if (ae && ae !== body && ae.blur) ae.blur();       // yazılan kart / kart ekleme kutusu kapansın
    const r = c.el.getBoundingClientRect();
    const ghost = c.el.cloneNode(true);
    ghost.classList.add('ghost'); ghost.classList.remove('editing');
    ghost.style.width = r.width + 'px'; ghost.style.height = r.height + 'px';
    body.appendChild(ghost);
    const list = c.el.parentNode;
    drag = {
      c, el: c.el, ghost, dx: p.x - r.left, dy: p.y - r.top, x: p.x, y: p.y, raf: 0, v: 0, list: null,
      fromCol: c.el.closest('.col').dataset.col, fromOrder: [...list.children].map(el => el.dataset.id)
    };
    c.el.classList.add('placeholder');
    body.classList.add('dragging');
    closeTabMenu();
    return true;
  }
  function colAt(x) {
    let best = 'todo', dist = Infinity;
    for (const c of COLS) {
      const r = colEls[c.key].root.getBoundingClientRect();
      const d = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
      if (d < dist) { dist = d; best = c.key; }
    }
    return best;
  }
  function cardBelow(list, y, skip) {
    for (const el of list.children) {
      if (el === skip) continue;
      const r = el.getBoundingClientRect();
      if (y < r.top + r.height / 2) return el;
    }
    return null;
  }
  function moveDrag(x, y) {
    const d = drag; if (!d) return;
    d.x = x; d.y = y;
    d.ghost.style.transform = `translate(${Math.round(x - d.dx)}px, ${Math.round(y - d.dy)}px) rotate(2deg)`;
    const key = colAt(x);
    for (const k of Object.keys(colEls)) colEls[k].root.classList.toggle('over', k === key);
    const list = colEls[key].list;
    const next = cardBelow(list, y, d.el);
    if (next) { if (d.el.nextSibling !== next || d.el.parentNode !== list) list.insertBefore(d.el, next); }
    else if (d.el.parentNode !== list || d.el.nextSibling) list.appendChild(d.el);
    edgeScroll(list, y);
  }
  // listenin üst / alt kenarına gelince kendiliğinden kaydır
  function edgeScroll(list, y) {
    const d = drag, r = list.getBoundingClientRect(), edge = 40;
    const v = y < r.top + edge ? -(r.top + edge - y) / 3 : y > r.bottom - edge ? (y - r.bottom + edge) / 3 : 0;
    d.v = Math.max(-24, Math.min(24, Math.round(v)));
    d.list = list;
    if (d.v && !d.raf) d.raf = requestAnimationFrame(stepScroll);
  }
  function stepScroll() {
    const d = drag; if (!d) return;
    d.raf = 0;
    if (!d.v || !d.list) return;
    const before = d.list.scrollTop;
    d.list.scrollTop += d.v;
    if (d.list.scrollTop !== before) moveDrag(d.x, d.y);
  }
  function endDrag(cancel) {
    const d = drag; if (!d) return;
    drag = null;
    if (d.raf) cancelAnimationFrame(d.raf);
    d.ghost.remove();
    d.el.classList.remove('placeholder');
    body.classList.remove('dragging');
    for (const k of Object.keys(colEls)) colEls[k].root.classList.remove('over');
    const colEl = d.el.closest('.col');
    if (cancel || !colEl || !noteById(d.c.id)) { render(); return; }
    const to = colEl.dataset.col;
    const order = [...d.el.parentNode.children].map(el => el.dataset.id).filter(Boolean);
    if (to === d.fromCol && order.length === d.fromOrder.length && order.every((id, i) => id === d.fromOrder[i])) { render(); return; }
    moveCard(d.c.id, to, order);
  }

  // ---------- arama ve etiket süzgeci ----------
  const filter = { q: '', tags: new Set() };
  const lowTr = s => String(s || '').toLocaleLowerCase('tr');
  function matches(n) {
    if (filter.q) { const t = lowTr(n.text); if (!filter.q.split(/\s+/).every(w => t.includes(w))) return false; }
    if (filter.tags.size) { const ts = R.tagsOf(n.text); if (![...filter.tags].some(t => ts.includes(t))) return false; }
    return true;
  }
  function toggleTag(tag) {
    const k = R.tagKey(tag);
    if (filter.tags.has(k)) filter.tags.delete(k); else filter.tags.add(k);
    render();
  }
  function clearFilter() {
    filter.q = ''; filter.tags.clear();
    $('findInput').value = ''; $('find').classList.remove('has');
    render();
  }
  let tagbarSig = '';
  function renderTagbar(tab) {
    const counts = new Map(), labels = new Map();
    for (const n of tab.notes) for (const e of R.tagEntries(n.text)) { counts.set(e.key, (counts.get(e.key) || 0) + 1); if (!labels.has(e.key)) labels.set(e.key, e.label); }
    for (const t of filter.tags) if (!counts.has(t)) counts.set(t, 0);   // seçili etiket kartlardan silinse de bırakılabilsin
    const list = [...counts].sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0], 'tr'));
    const sig = JSON.stringify([list, [...filter.tags], !!filter.q]);
    if (sig === tagbarSig) return;
    tagbarSig = sig;
    const bar = $('tagbar');
    bar.textContent = '';
    if (!list.length) return;
    const lb = document.createElement('span'); lb.className = 'lbl'; lb.textContent = 'Etiketler'; bar.appendChild(lb);
    for (const [t, n] of list) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'chip' + (filter.tags.has(t) ? ' on' : '');
      b.style.setProperty('--tag', R.tagColor(t));
      b.setAttribute('aria-pressed', String(filter.tags.has(t)));
      const label = '#' + (labels.get(t) || t);
      b.title = filter.tags.has(t) ? 'Süzgeçten çıkar' : 'Yalnızca ' + label + ' etiketli kartları göster';
      const dot = document.createElement('i'), cnt = document.createElement('span');
      cnt.className = 'n'; cnt.textContent = String(n);
      b.append(dot, label, cnt);
      b.onclick = () => toggleTag(t);
      bar.appendChild(b);
    }
    if (filter.tags.size || filter.q) {
      const x = document.createElement('button'); x.type = 'button'; x.className = 'chip clear'; x.textContent = 'Süzgeci temizle';
      x.onclick = clearFilter; bar.appendChild(x);
    }
  }
  $('findInput').addEventListener('input', () => {
    filter.q = lowTr($('findInput').value).trim();
    $('find').classList.toggle('has', !!$('findInput').value);
    render();
  });
  $('findInput').addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if ($('findInput').value) { $('findInput').value = ''; filter.q = ''; $('find').classList.remove('has'); render(); } else $('findInput').blur(); }
  });
  $('findClear').onmousedown = e => e.preventDefault();
  $('findClear').onclick = () => { $('findInput').value = ''; filter.q = ''; $('find').classList.remove('has'); render(); $('findInput').focus(); };

  // ---------- hatırlatıcı ----------
  let remFor = null;
  function closeRemMenu() { $('remMenu').classList.remove('open'); remFor = null; }
  function setRem(id, at) {
    if (!st) return;
    st.reminders = { ...(st.reminders || {}) };
    if (at) st.reminders[id] = at; else delete st.reminders[id];
    api.reminder(id, at || null);
    render();
    toast(at ? 'Hatırlatıcı kuruldu: ' + R.fmtReminder(at) : 'Hatırlatıcı kaldırıldı');
  }
  function openRemMenu(id, anchor) {
    const m = $('remMenu');
    if (m.classList.contains('open') && remFor === id) { closeRemMenu(); return; }
    remFor = id;
    m.textContent = '';
    const cur = remOf(id);
    const lb = document.createElement('div'); lb.className = 'lbl';
    lb.textContent = cur ? 'Hatırlatıcı: ' + R.fmtReminder(cur) : 'Ne zaman hatırlatayım?';
    m.appendChild(lb);
    const item = (icon, label, fn, cls) => {
      const b = document.createElement('button'); b.type = 'button'; if (cls) b.className = cls;
      b.innerHTML = Icons.svg(icon); b.append(label);
      b.onclick = () => { closeRemMenu(); fn(); };
      m.appendChild(b);
    };
    const presets = R.reminderPresets();
    presets.forEach(p => item('bell', p.label, () => setRem(id, p.at)));
    const row = document.createElement('div'); row.className = 'row';
    const inp = document.createElement('input'); inp.type = 'datetime-local'; inp.setAttribute('aria-label', 'Tarih ve saat');
    inp.value = R.toLocalInput(cur || (presets.find(p => p.label.startsWith('Yarın')) || presets[0]).at);
    const ok = document.createElement('button'); ok.type = 'button'; ok.textContent = 'Kur';
    const set = () => {
      const t = R.fromLocalInput(inp.value);
      if (!t || t < Date.now() - 60e3) { toast('Geçmiş bir zaman seçilemez'); return; }
      closeRemMenu(); setRem(id, t);
    };
    ok.onclick = set;
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); set(); } });
    row.append(inp, ok); m.appendChild(row);
    if (cur) { const sep = document.createElement('div'); sep.className = 'sep'; m.appendChild(sep); item('x', 'Hatırlatıcıyı kaldır', () => setRem(id, null), 'danger'); }
    m.classList.add('open');
    const r = anchor.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
    m.style.left = Math.round(Math.max(8, Math.min(innerWidth - w - 8, r.right - w))) + 'px';
    m.style.top = Math.round(r.bottom + 6 + h > innerHeight - 8 ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
  }

  // ---------- sekme seçimi ----------
  function closeTabMenu() { $('tabMenu').classList.remove('open'); $('tabPick').classList.remove('open'); }
  function openTabMenu() {
    const m = $('tabMenu');
    if (m.classList.contains('open')) { closeTabMenu(); return; }
    m.textContent = '';
    for (const t of (st && st.tabs) || []) {
      const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'menuitem');
      if (t.id === st.tabId) b.className = 'on';
      const dot = document.createElement('i'); dot.style.background = R.tone(t.color);
      const name = document.createElement('span'); name.className = 'name'; name.textContent = t.name;
      const n = document.createElement('span'); n.className = 'n'; n.textContent = (t.n || 0) + ' kart';
      b.append(dot, name, n);
      b.onclick = () => { closeTabMenu(); if (t.id !== st.tabId) { flushAll(); api.show(t.id); } };
      m.appendChild(b);
    }
    if (!m.children.length) return;
    const r = $('tabPick').getBoundingClientRect();
    m.style.left = Math.round(r.left) + 'px'; m.style.top = Math.round(r.bottom + 6) + 'px';
    m.classList.add('open'); $('tabPick').classList.add('open');
  }

  // ---------- başlangıç ----------
  buildColumns();
  $('tabPick').onclick = openTabMenu;
  $('addBtn').onclick = () => openComposer('todo');
  document.addEventListener('mousedown', e => {
    if (!e.target.closest('#tabMenu') && !e.target.closest('#tabPick')) closeTabMenu();
    if (!e.target.closest('#remMenu') && !e.target.closest('.tools .bell')) closeRemMenu();
  }, true);
  window.addEventListener('keydown', e => {
    if (drag && e.key === 'Escape') { e.preventDefault(); endDrag(true); return; }
    if (e.key === 'Escape' && $('tabMenu').classList.contains('open')) { closeTabMenu(); return; }
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.shiftKey && !e.altKey && (e.key === 'n' || e.key === 'N')) { e.preventDefault(); openComposer('todo'); }
    if (mod && !e.shiftKey && !e.altKey && /^[fFkK]$/.test(e.key)) { e.preventDefault(); $('findInput').focus(); $('findInput').select(); }
    if (e.key === 'Escape' && $('remMenu').classList.contains('open')) closeRemMenu();
  });
  // pencere arkaya geçti: yarım kalan sürüklemeyi bırak
  window.addEventListener('blur', () => {
    if (drag) endDrag(true);
    if (pressing) { pressing = null; stopPress(); flushRender(); }
  });
  let resizeT = null;
  window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => clampCards([...cards.values()]), 150); });
  window.addEventListener('beforeunload', flushAll);
  api.onDenied((id, by) => {
    const c = cards.get(id);
    if (c) { c.denied = true; if (typing && typing.id === id) { typing = null; clearTimeout(typingT); } if (c.ed.isFocused()) c.ed.blur(); }
    toast((by || 'Biri') + ' bu kartı düzenliyor, yazdıkların kaydedilmedi');
  });
  api.onImage(name => {
    document.querySelectorAll('.cover img[data-name]').forEach(img => {
      if (img.dataset.name === name) img.src = 'kref://thumb/' + encodeURIComponent(name) + '?r=' + Date.now();
    });
  });
  api.onSettings(s => applySettings(s));
  if (darkMq && darkMq.addEventListener) darkMq.addEventListener('change', () => { if ((settings.theme || 'night') === 'system') applySettings(); });
  api.onData(receive);
  applySettings({});
  Promise.resolve(api.getSettings()).then(s => { if (s) applySettings(s); }).catch(() => {});
  Promise.resolve(api.get()).then(receive).catch(() => {});
})();
