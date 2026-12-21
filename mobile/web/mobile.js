// NomadApp — telefon uygulaması (Android, Capacitor). Masaüstüyle aynı ekip verisi, aynı yerden:
// Ekip notları ve İkonlar; Kişisel › İkonlarım kullanıcının kendi Google Drive'ında (bilgisayardakiyle aynı veri).
// Eşitleme masaüstündeki company.js ve drive.js ile aynı kod.
(() => {
  'use strict';
  const NOMAD = window.NOMAD || { version: '0.0.0', repo: '' };
  const C = window.KenarCompany, R = window.KenarRender, Icons = window.Icons;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const svg = n => Icons.svg(n);
  const body = document.body;
  const lowTr = s => String(s || '').toLocaleLowerCase('tr');
  const nameKey = s => lowTr(s).replace(/ı/g, 'i').trim();   // ad karşılaştırma (ekip eşitlemesindeki gibi)

  // ---------- telefon özellikleri (Capacitor eklentileri; tarayıcıda yoklar) ----------
  const Cap = window.Capacitor;
  const NATIVE = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  const plug = name => { if (!NATIVE) return null; try { return Cap.registerPlugin ? Cap.registerPlugin(name) : (Cap.Plugins || {})[name] || null; } catch { return null; } };
  const GPlug = plug('NomadGoogle') || window.__NOMAD_GOOGLE_TEST || null;   // telefonda Google girişi (kendi eklentimiz)
  const UpdP = plug('NomadUpdate') || window.__NOMAD_UPDATE_TEST || null;   // tek dokunuşla güncelleme (kendi eklentimiz)
  const Notif = plug('LocalNotifications'), Share = plug('Share'), Files = plug('Filesystem'), Browser = plug('Browser'), AppP = plug('App'), Bars = plug('SystemBars');
  const listen = (pl, ev, fn) => { try { const r = pl && pl.addListener(ev, fn); if (r && r.catch) r.catch(() => {}); } catch {} };

  // ---------- küçük kayıtlar (localStorage) ve büyükler (IndexedDB: önbellek, resimler) ----------
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
    del(k) { try { localStorage.removeItem(k); } catch {} }
  };
  const K = { cfg: 'nomad-cfg', auth: 'nomad-auth', prefs: 'nomad-prefs', sel: 'nomad-sel', view: 'nomad-view', iconAt: 'nomad-icon-notify-at',
    ftrash: 'nomad-file-trash', uploads: 'nomad-uploads', psel: 'nomad-psel',
    google: 'nomad-google', puploads: 'nomad-pic-uploads', pftrash: 'nomad-pic-ftrash', pcache: 'nomad-picons-', pdrive: 'nomad-pdrive-', lastName: 'nomad-last-name', asked: 'nomad-notif-asked', updSkip: 'nomad-upd-skip' };
  const idb = (() => {
    let dbp = null;
    const open = () => dbp || (dbp = new Promise((res, rej) => {
      const r = indexedDB.open('nomadapp', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    }));
    const run = (mode, fn) => open().then(db => new Promise((res, rej) => {
      const tx = db.transaction('kv', mode), req = fn(tx.objectStore('kv'));
      tx.oncomplete = () => res(req ? req.result : undefined); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error);
    }));
    return {
      get: k => run('readonly', s => s.get(k)).catch(() => undefined),
      set: (k, v) => run('readwrite', s => s.put(v, k)).catch(() => {}),
      del: k => run('readwrite', s => s.delete(k)).catch(() => {})
    };
  })();
  const prefs = () => ({ team: true, icons: true, light: false, ...LS.get(K.prefs, {}) });
  const setPref = (k, v) => LS.set(K.prefs, { ...LS.get(K.prefs, {}), [k]: v });

  // ---------- genel yardımcılar ----------
  let toastT = null;
  function toast(msg, actionLabel, action, ms, sub) {
    const t = $('toast');
    const m = el('div', 'tmsg'); m.textContent = msg;
    if (sub) { const s = el('small'); s.textContent = sub; m.appendChild(s); }
    t.replaceChildren(m);
    if (action) { const b = el('button', 'btn'); b.type = 'button'; b.textContent = actionLabel; b.onclick = () => { t.classList.remove('show'); action(); }; t.appendChild(b); }
    t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms || (action ? 6500 : 2600));
  }
  function confirmBox(msg, cb, { title = 'Emin misin?', ok = 'Sil' } = {}) {
    const m = $('modal'), bg = $('modalBg');
    m.innerHTML = '<h3></h3><p></p><div class="row"><button class="btn" data-x>Vazgeç</button><button class="btn danger" data-ok></button></div>';
    m.querySelector('h3').textContent = title; m.querySelector('p').textContent = msg; m.querySelector('[data-ok]').textContent = ok;
    const close = () => { bg.hidden = true; };
    m.querySelector('[data-ok]').onclick = () => { close(); cb(); };
    m.querySelector('[data-x]').onclick = close;
    bg.onclick = e => { if (e.target === bg) close(); };
    bg.hidden = false;
  }
  const hex = u8 => Array.from(u8, b => b.toString(16).padStart(2, '0')).join('');
  const rnd = n => { const b = new Uint8Array(n); crypto.getRandomValues(b); return b; };
  const newId = () => Date.now().toString(36) + hex(rnd(4));
  const noteId = () => Math.random().toString(36).slice(2, 10);
  const safeFile = v => String(v || '').replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 80) || 'dosya';
  const mimeOf = n => 'image/' + (String(n).split('.').pop() || 'png').toLowerCase().replace('jpg', 'jpeg');
  const firstLine = t => (String(t || '').split('\n').map(l => l.replace(R.TASK_RE, '$2').trim()).find(Boolean) || '(boş kart)').slice(0, 80);
  function ago(t) {
    const s = (Date.now() - t) / 1000;
    if (s < 60) return 'az önce';
    if (s < 3600) return Math.floor(s / 60) + ' dk önce';
    if (s < 86400) return Math.floor(s / 3600) + ' sa önce';
    if (s < 172800) return 'dün';
    return new Date(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
  }
  async function sha1hex(bytes) {
    try { return hex(new Uint8Array(await crypto.subtle.digest('SHA-1', bytes))); }
    catch { return hex(rnd(12)); }   // güvenli bağlam yoksa: içerikten değil rastgele ad
  }
  function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
  function openExternal(url) {
    if (!/^https?:\/\//i.test(url || '')) return;
    if (Browser) Browser.open({ url }).catch(() => window.open(url, '_blank')); else window.open(url, '_blank');
  }
  function pickFiles(accept, multiple) {
    return new Promise(res => {
      const inp = document.createElement('input'); inp.type = 'file'; if (accept) inp.accept = accept; inp.multiple = !!multiple;
      inp.onchange = () => res([...inp.files]);
      inp.click();
    });
  }

  // ---------- tema ----------
  function applyTheme() {
    const light = !!prefs().light; body.classList.toggle('theme-light', light); body.classList.toggle('theme-night', !light);
    // durum çubuğu simgeleri temaya uysun (koyu temada açık renk simgeler)
    if (Bars) Promise.resolve().then(() => Bars.setStyle({ style: light ? 'LIGHT' : 'DARK' })).catch(() => {});
  }

  // ---------- ekip bağlantısı ----------
  let company = null, ui = { tabs: [], trash: [], templates: [], roster: [] }, locks = {}, st = { status: 'unconfigured' };
  let psync = null, pbackend = null;   // Kişisel (Google Drive): Notlarım + İkonlarım
  // pano: 'team' ekip notları, 'mine' kişisel notlar (bilgisayardaki Kişisel pano; Drive üzerinden)
  let board = 'team', pui = { tabs: [], trash: [], templates: [], roster: [] };
  const BS = () => (board === 'mine' ? psync : company);
  const BU = () => (board === 'mine' ? pui : ui);
  const myName = () => (company && company.auth && company.auth.name) || '';
  const myUid = () => (company && company.auth && company.auth.uid) || '';
  const isMe = (by, uid) => (!!uid && uid === myUid()) || (!!by && nameKey(by) === nameKey(myName()));

  // ---------- resimler: yerelde (IndexedDB), yoksa ekipten ----------
  const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
  const imgUrl = new Map(), thumbUrl = new Map(), imgBusy = new Set(), imgFail = new Map();
  function imgSrc(name) { if (!name) return ''; const u = imgUrl.get(name); if (u) return u; loadImg(name); return BLANK; }
  function thumbSrc(name) { if (!name) return ''; const u = thumbUrl.get(name) || imgUrl.get(name); if (u) return u; loadImg(name); return BLANK; }
  async function loadImg(name) {
    if (imgBusy.has(name) || imgUrl.has(name)) return;
    const f = imgFail.get(name); if (f && Date.now() - f < 60e3) return;
    imgBusy.add(name);
    try {
      let blob = await idb.get('img:' + name);
      if (!blob && company && company.canImages() && st.status === 'online') {
        const bytes = await company.getImage(name).catch(() => null);
        if (bytes) { blob = new Blob([bytes], { type: mimeOf(name) }); idb.set('img:' + name, blob); }
      }
      if (!blob && psync && psync.status === 'online') {   // İkonlarım'ın resimleri Drive'da
        const bytes = await psync.getImage(name).catch(() => null);
        if (bytes) { blob = new Blob([bytes], { type: mimeOf(name) }); idb.set('img:' + name, blob); }
      }
      if (!blob) { imgFail.set(name, Date.now()); return; }
      imgUrl.set(name, URL.createObjectURL(blob));
      if (blob.size > 250e3) {
        let tb = await idb.get('thumb:' + name);
        if (!tb) { tb = await makeThumb(blob); if (tb) idb.set('thumb:' + name, tb); }
        if (tb) thumbUrl.set(name, URL.createObjectURL(tb));
      }
      imageReady(name);
    } catch { imgFail.set(name, Date.now()); }
    finally { imgBusy.delete(name); }
  }
  function imageReady(name) {
    document.querySelectorAll('img[data-name]').forEach(im => { if (im.dataset.name === name) im.src = im.dataset.full ? imgSrc(name) : thumbSrc(name); });
  }
  function retryImages() {
    imgFail.clear();
    document.querySelectorAll('img[data-name]').forEach(im => { if (im.src === BLANK) loadImg(im.dataset.name); });
  }
  const toBlob = (cv, type, q) => new Promise(r => cv.toBlob(r, type, q));
  async function makeThumb(blob) {
    try {
      const bmp = await createImageBitmap(blob);
      const s = Math.min(1, 480 / Math.max(bmp.width, bmp.height));
      const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(bmp.width * s)); cv.height = Math.max(1, Math.round(bmp.height * s));
      cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
      return await toBlob(cv, 'image/webp', 0.82);
    } catch { return null; }
  }
  // gönderilmeden önce küçültülür (en uzun kenar 2560 px; büyükler JPEG) — masaüstüyle aynı kural
  async function prepImage(blob, ext) {
    ext = String(ext || '').toLowerCase().replace('jpeg', 'jpg');
    if (!['png', 'jpg', 'webp', 'gif', 'bmp'].includes(ext)) ext = (String(blob.type).split('/')[1] || 'png').replace('jpeg', 'jpg');
    if (!['png', 'jpg', 'webp', 'gif', 'bmp'].includes(ext)) ext = 'png';
    let bytes = new Uint8Array(await blob.arrayBuffer());
    if (ext !== 'gif') {
      try {
        const bmp = await createImageBitmap(blob);
        const big = Math.max(bmp.width, bmp.height) > 2560;
        if (big || bytes.length > 1.2e6 || ext === 'bmp') {
          const s = Math.min(1, 2560 / Math.max(bmp.width, bmp.height));
          const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * s); cv.height = Math.round(bmp.height * s);
          cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
          let out = ext === 'png' ? await toBlob(cv, 'image/png') : null;
          if (out && out.size <= 1.2e6) ext = 'png'; else { out = await toBlob(cv, 'image/jpeg', 0.88); ext = 'jpg'; }
          bytes = new Uint8Array(await out.arrayBuffer());
        }
      } catch {}
    }
    return bytes.length > 4e6 ? null : { bytes, ext };
  }
  async function addImage(input, ext, to) {
    const S = to || company;
    if (!S || (to ? S.status !== 'online' : !S.canImages())) return { error: to ? 'Google hesabı bağlı değil' : 'Ekibe bağlı değilsin' };
    const blob = input instanceof Blob ? input : new Blob([input], { type: mimeOf('x.' + (ext || 'png')) });
    const p = await prepImage(blob, ext || (input && input.name ? input.name.split('.').pop() : ''));
    if (!p) return { error: 'Resim çok büyük (en fazla 4 MB)' };
    const name = (await sha1hex(p.bytes)).slice(0, 24) + '.' + p.ext;
    const out = new Blob([p.bytes], { type: mimeOf(name) });
    idb.set('img:' + name, out);
    if (!imgUrl.has(name)) imgUrl.set(name, URL.createObjectURL(out));
    const uploaded = await S.putImage(name, p.bytes, mimeOf(name)).catch(() => false);
    const qk = to ? K.puploads : K.uploads;
    if (!uploaded) { LS.set(qk, [...new Set([...LS.get(qk, []), name])]); }
    return { name, uploaded };
  }
  async function retryUploads(personal) {
    const S = personal ? psync : company, qk = personal ? K.puploads : K.uploads;
    const list = LS.get(qk, []); if (!list.length || !S || (personal ? S.status !== 'online' : !S.canImages())) return;
    const left = [];
    for (const name of list) {
      const blob = await idb.get('img:' + name);
      if (!blob) continue;
      const ok = await S.putImage(name, new Uint8Array(await blob.arrayBuffer()), mimeOf(name)).catch(() => false);
      if (!ok) left.push(name);
    }
    LS.set(qk, left);
  }

  // ---------- ekip notları ----------
  const isComplete = n => R.isComplete(n);
  const colKey = n => (isComplete(n) ? 'done' : n.col === 'doing' ? 'doing' : 'todo');
  const ST = { doing: 'Yapılıyor', todo: 'Yapılacak', done: 'Bitti' };
  const tabOf = id => BU().tabs.find(t => t.id === id);
  function findNote(id) { for (const t of BU().tabs) { const n = t.notes.find(x => x.id === id); if (n) return [n, t]; } return null; }
  const lockOf = id => (board === 'team' && locks[id] ? locks[id].name || 'Biri' : '');
  const isMine = n => !!n.who && !!myName() && nameKey(n.who) === nameKey(myName());
  const hasPos = n => typeof n.pos === 'number';
  function sortNotes(list) {
    return list.slice().sort(([a], [b]) => (!!b.pinned - !!a.pinned) || (hasPos(a) !== hasPos(b) ? (hasPos(a) ? 1 : -1)
      : hasPos(a) ? (a.pos - b.pos) || (a.id < b.id ? -1 : 1) : ((b.t || 0) - (a.t || 0))));
  }
  // taze durumdan değiştir ve gönder (masaüstündeki gibi: yalnız değişen alanlar gider)
  function mutate(id, fn) {
    if (!BS()) return false;
    const u = BS().uiState();
    for (const t of u.tabs) {
      const n = t.notes.find(x => x.id === id);
      if (!n) continue;
      if (fn(n, t, u) === false) return false;
      BS().saveUi(u); BS().emitData();
      return true;
    }
    return false;
  }
  const beforeDone = new Map();
  function setComplete(n, on) {
    if (R.taskStats(n.text).total) {
      if (on) { beforeDone.set(n.id, n.text); n.text = R.setAllTasks(n.text, true); }
      else {
        const prev = beforeDone.get(n.id);
        n.text = prev && R.setAllTasks(prev, true) === n.text && prev !== n.text ? prev : R.setAllTasks(n.text, false);
        beforeDone.delete(n.id);
      }
      delete n.done;
    } else if (on) n.done = true; else delete n.done;
  }
  function setStatus(id, to) {
    let label = '';
    const ok = mutate(id, n => {
      const was = colKey(n); if (was === to) return false;
      label = firstLine(n.text);
      if (to === 'done') setComplete(n, true); else if (was === 'done') setComplete(n, false);
      if (to === 'doing') n.col = 'doing'; else delete n.col;
    });
    if (ok) toast(`“${label}”: ${ST[to]}`);
  }
  function toggleTask(id, line) {
    if (lockOf(id)) { toast(lockOf(id) + ' bu kartı düzenliyor'); renderTeam(); return; }
    mutate(id, n => {
      const ls = String(n.text).split('\n'), m = ls[line] && ls[line].match(R.TASK_RE);
      if (!m) return false;
      ls[line] = ls[line].replace(/\[([ xX])\]/, m[1] === ' ' ? '[x]' : '[ ]');
      n.text = ls.join('\n');
    });
  }
  function moveNote(id, toTab, silent) {
    const u = BS().uiState();
    let note = null, from = null;
    for (const t of u.tabs) { const i = t.notes.findIndex(x => x.id === id); if (i >= 0) { note = t.notes.splice(i, 1)[0]; from = t; break; } }
    const to = u.tabs.find(t => t.id === toTab);
    if (!note || !to || from === to) return;
    delete note.pos;
    to.notes.push(note);
    BS().saveUi(u); BS().emitData();
    if (!silent) toast(`“${firstLine(note.text)}” → ${to.name}`, 'Geri al', () => moveNote(id, from.id, true));
  }
  function trashNote(id) {
    const u = BS().uiState();
    for (const t of u.tabs) {
      const i = t.notes.findIndex(x => x.id === id);
      if (i < 0) continue;
      const n = t.notes.splice(i, 1)[0];
      u.trash = [{ ...n, tab: t.id, tabName: t.name, at: Date.now(), delBy: myName() }, ...(u.trash || []).filter(e => e.id !== id)];
      BS().saveUi(u); BS().emitData();
      toast('Kart çöp kutusuna taşındı', 'Geri al', () => restoreNote(id));
      return;
    }
  }
  function restoreNote(id) {
    const u = BS().uiState(), e = (u.trash || []).find(x => x.id === id);
    if (!e) return;
    const { tab, tabName, at, delBy, ...note } = e;
    const t = u.tabs.find(x => x.id === tab) || u.tabs[0];
    if (!t) return;
    u.trash = u.trash.filter(x => x.id !== id);
    t.notes.push(note);
    BS().saveUi(u); BS().emitData();
    toast('Kart geri getirildi');
  }
  function addCard(tabId) {
    if (!tabOf(tabId)) return;
    const u = BS().uiState(), t = u.tabs.find(x => x.id === tabId);
    const n = { id: noteId(), text: '', pinned: false, t: Date.now() };
    t.notes.push(n);
    BS().saveUi(u); BS().emitData();
    openEditor(n.id, true);
  }

  // ---------- görünüm durumu ----------
  let view = LS.get(K.view, 'team');           // team | notes (kişisel notlar) | icons | picons | settings
  if (view === 'notes') board = 'mine';
  const selKey = () => (board === 'mine' ? K.psel : K.sel);
  let teamSel = LS.get(selKey(), null);        // sütun id'si, ':urgent' ya da ':mine'
  let doneOpen = false;

  function cardBody(n) {
    const frag = document.createDocumentFragment();
    const lines = String(n.text || '').split('\n');
    const MAX = 7;
    let title = null, shown = 0, extra = 0, inCode = false, code = [];
    const pushCode = () => { if (shown < MAX) { const pre = el('pre'); pre.textContent = code.join('\n'); frag.appendChild(pre); shown++; } else extra++; code = []; };
    lines.forEach((line, i) => {
      if (/^\s*```/.test(line)) { if (inCode) pushCode(); inCode = !inCode; return; }
      if (inCode) { code.push(line); return; }
      const m = line.match(R.TASK_RE);
      if (!title) {
        if (!line.trim()) return;
        if (!m) { title = el('div', 'ct'); title.textContent = line.trim(); frag.appendChild(title); return; }
        title = true;
      }
      if (shown >= MAX) { if (line.trim()) extra++; return; }
      if (m) {
        const row = el('label', 'task' + (m[1] !== ' ' ? ' on' : ''));
        const cb = el('input'); cb.type = 'checkbox'; cb.checked = m[1] !== ' '; cb.dataset.line = i;
        const sp = el('span'); sp.textContent = m[2];
        row.append(cb, sp); frag.appendChild(row); shown++;
      } else if (line.trim()) { const d = el('div', 'cl'); d.textContent = line; frag.appendChild(d); shown++; }
    });
    if (inCode && code.length) pushCode();
    if (extra) frag.appendChild(el('div', 'cmore', `+${extra} satır daha`));
    if (!title) { const t = el('div', 'ct'); t.textContent = n.images && n.images.length ? '(resim)' : '(boş kart)'; frag.prepend(t); }
    return frag;
  }
  function cardEl(n, t, showCol) {
    const k = colKey(n), lk = lockOf(n.id);
    const c = el('div', 'card' + (n.urgent ? ' urgent' : '') + (k === 'done' ? ' done' : ''));
    c.dataset.id = n.id;
    c.style.setProperty('--stc', `var(--st-${k})`);
    c.appendChild(cardBody(n));
    if (n.images && n.images.length) {
      const s = el('div', 'cimgs');
      n.images.slice(0, 4).forEach(name => { const im = el('img'); im.alt = ''; im.loading = 'lazy'; im.dataset.name = name; im.src = thumbSrc(name); s.appendChild(im); });
      if (n.images.length > 4) s.appendChild(el('span', 'more', '+' + (n.images.length - 4)));
      c.appendChild(s);
    }
    const meta = el('div', 'cmeta');
    const bdg = (cls, icon, txt) => { const b = el('span', 'bdg ' + cls); b.innerHTML = (icon ? svg(icon) : '') + '<span></span>'; b.lastChild.textContent = txt; meta.appendChild(b); };
    if (showCol) bdg('col', '', t.name);
    if (n.urgent && k !== 'done') bdg('urg', 'flag', 'Acil');
    if (lk) bdg('lock', 'pencil', lk + ' düzenliyor');
    const ts = R.taskStats(n.text); if (ts.total) bdg('', 'check', `${ts.done}/${ts.total}`);
    if (n.due && k !== 'done') { const late = n.due < Date.now(), soon = !late && n.due - Date.now() < 864e5; bdg(late ? 'late' : soon ? 'soon' : '', 'clock', late ? 'gecikti · ' + R.fmtReminder(n.due) : R.fmtReminder(n.due)); }
    if (n.who) bdg('', 'user', n.who);
    const by = el('span', 'by'); by.textContent = (n.by ? n.by + ' · ' : '') + (n.t ? ago(n.t) : ''); meta.appendChild(by);
    c.appendChild(meta);
    c.addEventListener('change', e => { const cb = e.target.closest('input[data-line]'); if (cb) toggleTask(n.id, Number(cb.dataset.line)); });
    c.addEventListener('click', e => { if (e.target.closest('.task')) return; openEditor(n.id); });
    return c;
  }
  function teamItems() {
    if (teamSel === ':urgent') return BU().tabs.flatMap(t => t.notes.filter(n => n.urgent && !isComplete(n)).map(n => [n, t]));
    if (teamSel === ':mine') return BU().tabs.flatMap(t => t.notes.filter(n => isMine(n) && !isComplete(n)).map(n => [n, t]));
    const t = tabOf(teamSel); return t ? t.notes.map(n => [n, t]) : [];
  }
  function renderTeam() {
    const box = $('teamView');
    if (view !== 'team' && view !== 'notes') return;
    const keep = box.scrollTop;
    if (board === 'mine' && !piconReady()) { renderMineGate(box); renderChrome(); return; }
    if (!BU().tabs.length) {
      if (board === 'mine') { box.innerHTML = '<div class="empty"><b>Henüz kişisel not yok.</b><br>Bilgisayarda Kişisel panoya not ekleyince burada görünür.</div>'; renderChrome(); return; }
      const waiting = st.status !== 'online';
      box.innerHTML = `<div class="empty">${waiting ? (st.status === 'denied' ? '<b>Ekibe ulaşılamadı.</b><br>Ekip kodunu kontrol et (Ayarlar › Ekipten çık, sonra yeniden bağlan).' : 'Ekip notları yükleniyor…') : '<b>Ekipte henüz sütun yok.</b><br>Bilgisayarda NomadApp’te sütun ekleyince burada görünür.'}</div>`;
      renderChrome(); return;
    }
    if (!teamSel || (teamSel[0] !== ':' && !tabOf(teamSel))) { teamSel = BU().tabs[0].id; LS.set(selKey(), teamSel); }
    const special = teamSel[0] === ':';
    const items = sortNotes(teamItems());
    const groups = { doing: [], todo: [], done: [] };
    items.forEach(([n, t]) => groups[colKey(n)].push([n, t]));
    const out = [];
    if (special) out.push(el('div', 'note-bar', teamSel === ':urgent' ? 'Bütün sütunlardaki acil işaretli açık kartlar.' : `Sana (${esc(myName())}) atanmış açık kartlar.`));
    for (const k of ['doing', 'todo', 'done']) {
      const list = groups[k];
      if (k === 'done' && (special || !list.length)) continue;
      if (k === 'doing' && !list.length) continue;
      const h = el(k === 'done' ? 'button' : 'div', 'sec-h' + (k === 'done' && !doneOpen ? ' folded' : ''));
      h.style.setProperty('--stc', `var(--st-${k})`);
      h.innerHTML = `<i class="stdot"></i><span>${ST[k]}</span><span class="n">${list.length}</span>` + (k === 'done' ? `<span class="chev">${svg('chev')}</span>` : '');
      if (k === 'done') { h.type = 'button'; h.onclick = () => { doneOpen = !doneOpen; renderTeam(); }; }
      out.push(h);
      if (k === 'done' && !doneOpen) continue;
      const cards = el('div', 'cards');
      list.forEach(([n, t]) => cards.appendChild(cardEl(n, t, special)));
      if (!list.length) cards.appendChild(el('div', 'empty', special ? 'Kart yok.' : 'Bu sütunda yapılacak kart yok. Sağ alttaki <b>+</b> ile ekle.'));
      out.push(cards);
    }
    box.replaceChildren(...out);
    box.scrollTop = keep;
    renderChrome();
  }

  // ---------- kart düzenleme (tam ekran) ----------
  let ed = null;   // { id, isNew, ro, locked, saveT, dirty, refs }
  async function openEditor(id, isNew) {
    const f = findNote(id); if (!f) return;
    if (ed) closeEditor();
    ed = { id, isNew: !!isNew, ro: '', locked: false, saveT: null, dirty: false };
    buildEditor();
    $('editor').hidden = false;
    const r = board === 'mine' ? null : await (company.lock(id).catch(() => null));   // kişisel notta kilit yok
    if (!ed || ed.id !== id) { if (r && r.ok) company.unlock(id); return; }
    if (r && r.ok) ed.locked = true;
    else if (r && r.by) ed.ro = r.by;
    refreshEditor();
    if (ed.isNew && !ed.ro) setTimeout(() => { const ta = $('editor').querySelector('.ed-text'); if (ta) ta.focus(); }, 60);
  }
  function saveText() {
    if (!ed || !ed.refs) return;
    clearTimeout(ed.saveT); ed.saveT = null;
    const v = ed.refs.ta.value;
    mutate(ed.id, n => { if (n.text === v) return false; n.text = v; n.t = Date.now(); });
    ed.dirty = false;
  }
  function closeEditor() {
    if (!ed) return;
    const cur = ed;
    if (cur.refs && cur.dirty) saveText();
    const f = findNote(cur.id);
    if (cur.isNew && f && !String(f[0].text).trim() && !(f[0].images && f[0].images.length)) {
      const u = BS().uiState();
      for (const t of u.tabs) t.notes = t.notes.filter(n => n.id !== cur.id);
      BS().saveUi(u); BS().emitData();
    }
    if (cur.locked) company.unlock(cur.id);
    ed = null;
    $('editor').hidden = true; $('editor').replaceChildren();
  }
  function buildEditor() {
    const box = $('editor');
    const top = el('div', 'ed-top');
    const back = el('button', 'icon-btn', svg('back')); back.type = 'button'; back.setAttribute('aria-label', 'Kapat'); back.onclick = closeEditor;
    const ttl = el('b'); ttl.textContent = 'Kart';
    const col = el('small');
    top.append(back, ttl, col);
    const bd = el('div', 'ed-body');
    const lock = el('div', 'ed-lock'); lock.hidden = true;
    const ta = el('textarea', 'ed-text'); ta.placeholder = 'Kartın ilk satırı başlık olur'; ta.setAttribute('aria-label', 'Kart metni');
    ta.oninput = () => {
      ed.dirty = true; autosize(ta);
      clearTimeout(ed.saveT); ed.saveT = setTimeout(saveText, 600);
    };
    ta.onblur = () => { if (ed && ed.dirty) saveText(); };
    const hint = el('div', 'ed-hint', 'Satır başına <b>[ ]</b> yazınca yapılacak maddesi olur · <b>@ad</b> ile birinden bahset');
    // durum
    const stRow = el('div', 'ed-row'); stRow.appendChild(el('span', 'ed-lbl', 'Durum'));
    const seg = el('div', 'seg');
    for (const k of ['todo', 'doing', 'done']) {
      const b = el('button'); b.type = 'button'; b.dataset.st = k; b.textContent = ST[k]; b.style.setProperty('--stc', `var(--st-${k})`);
      b.onclick = () => { if (ed.ro) return; if (ed.dirty) saveText(); setStatus(ed.id, k); };
      seg.appendChild(b);
    }
    stRow.appendChild(seg);
    // acil
    const urg = el('button', 'toggle-row urg', '<b>Acil</b><span class="sw"></span>'); urg.type = 'button'; urg.setAttribute('role', 'switch');
    urg.onclick = () => { if (ed.ro) return; mutate(ed.id, n => { if (n.urgent) delete n.urgent; else n.urgent = true; }); };
    // sütun ve kişi
    const pair = el('div', 'ed-pair');
    const colR = el('div', 'ed-row'); colR.appendChild(el('label', '', 'Sütun'));
    const colSel = el('select', 'ed-sel'); colSel.onchange = () => { if (ed.ro) return; if (ed.dirty) saveText(); moveNote(ed.id, colSel.value); };
    colR.appendChild(colSel);
    const whoR = el('div', 'ed-row'); whoR.appendChild(el('label', '', 'Kim yapıyor'));
    const whoSel = el('select', 'ed-sel'); whoSel.onchange = () => { if (ed.ro) return; const v = whoSel.value; mutate(ed.id, n => { if (v) n.who = v; else delete n.who; }); };
    whoR.appendChild(whoSel);
    pair.append(colR, whoR);
    // son tarih
    const dueR = el('div', 'ed-row'); dueR.appendChild(el('label', '', 'Son tarih'));
    const dueP = el('div', 'ed-pair');
    const dueIn = el('input', 'ed-in'); dueIn.type = 'datetime-local';
    dueIn.onchange = () => { if (ed.ro) return; const t = R.fromLocalInput(dueIn.value); mutate(ed.id, n => { if (t) n.due = t; else delete n.due; }); };
    const dueX = el('button', 'btn', 'Kaldır'); dueX.type = 'button'; dueX.style.flex = '0 0 auto';
    dueX.onclick = () => { if (ed.ro) return; dueIn.value = ''; mutate(ed.id, n => { if (!n.due) return false; delete n.due; }); };
    dueP.append(dueIn, dueX); dueR.appendChild(dueP);
    // resimler
    const imR = el('div', 'ed-row'); imR.appendChild(el('span', 'ed-lbl', 'Resimler'));
    const imgs = el('div', 'ed-imgs'); imR.appendChild(imgs);
    // sil
    const del = el('button', 'btn danger', svg('trash') + 'Çöp kutusuna taşı'); del.type = 'button';
    del.onclick = () => { if (ed.ro) { toast(ed.ro + ' bu kartı düzenliyor'); return; } const id = ed.id; ed.isNew = false; if (ed.dirty) saveText(); closeEditor(); trashNote(id); };
    const foot = el('div', 'ed-foot');
    bd.append(lock, ta, hint, stRow, urg, pair, dueR, imR, del, foot);
    box.replaceChildren(top, bd);
    ed.refs = { ta, lock, col, seg, urg, colSel, whoSel, dueIn, dueX, imgs, foot, del };
    refreshEditor();
  }
  function autosize(ta) { ta.style.height = 'auto'; ta.style.height = Math.max(160, ta.scrollHeight + 2) + 'px'; }
  function refreshEditor() {
    if (!ed || !ed.refs) return;
    const f = findNote(ed.id);
    if (!f) { toast('Kart silinmiş ya da taşınmış'); ed.isNew = false; closeEditor(); return; }
    const [n, t] = f, r = ed.refs;
    if (!ed.ro && lockOf(n.id) && !ed.locked) ed.ro = lockOf(n.id);
    r.lock.hidden = !ed.ro; r.lock.textContent = ed.ro ? `${ed.ro} bu kartı düzenliyor; o bitirince düzenleyebilirsin.` : '';
    r.ta.readOnly = !!ed.ro;
    if (document.activeElement !== r.ta && !ed.dirty && r.ta.value !== n.text) r.ta.value = n.text;
    autosize(r.ta);
    r.col.textContent = t.name;
    const k = colKey(n);
    r.seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.st === k)));
    r.urg.setAttribute('aria-checked', String(!!n.urgent));
    r.colSel.replaceChildren(...BU().tabs.map(x => { const o = el('option'); o.value = x.id; o.textContent = x.name; o.selected = x.id === t.id; return o; }));
    const names = [...new Set([...(BU().roster || []).map(m => m && m.name).filter(Boolean), ...(n.who ? [n.who] : [])])].sort((a, b) => a.localeCompare(b, 'tr'));
    r.whoSel.replaceChildren(el('option', '', '—'), ...names.map(nm => { const o = el('option'); o.value = nm; o.textContent = nm; o.selected = nm === n.who; return o; }));
    r.whoSel.firstChild.value = ''; if (!n.who) r.whoSel.value = '';
    if (document.activeElement !== r.dueIn) r.dueIn.value = n.due ? R.toLocalInput(n.due) : '';
    r.dueX.disabled = !n.due;
    const imgs = (n.images || []).map(name => {
      const w = el('div', 'ed-img');
      const im = el('img'); im.alt = ''; im.dataset.name = name; im.src = thumbSrc(name); im.onclick = () => openViewer(imgSrc(name), 'Resim', name);
      const x = el('button', '', svg('x')); x.type = 'button'; x.setAttribute('aria-label', 'Resmi kaldır');
      x.onclick = () => { if (ed.ro) return; mutate(ed.id, m => { m.images = (m.images || []).filter(v => v !== name); if (!m.images.length) delete m.images; }); };
      w.append(im, x); return w;
    });
    const add = el('button', 'ed-add', svg('plus')); add.type = 'button'; add.setAttribute('aria-label', 'Resim ekle');
    add.onclick = async () => {
      if (ed.ro) return;
      const id = ed.id, files = await pickFiles('image/*', true);
      for (const file of files) {
        toast('Resim gönderiliyor…', null, null, 30000);
        const res = await addImage(file, null, board === 'mine' ? psync : null);
        if (res.error) { toast(res.error); continue; }
        mutate(id, m => { m.images = [...(m.images || []), res.name]; });
        toast(res.uploaded ? 'Resim eklendi' : 'Resim eklendi; bağlantı gelince gönderilecek');
      }
    };
    r.imgs.replaceChildren(...imgs, ...(ed.ro ? [] : [add]));
    r.foot.textContent = (n.by ? n.by + ' yazdı · ' : '') + (n.t ? ago(n.t) : '');
  }

  // ---------- resim görüntüleyici ----------
  function openViewer(src, title, name, onShare) {
    const v = $('viewer');
    const top = el('div', 'vw-top');
    const x = el('button', 'icon-btn', svg('x')); x.type = 'button'; x.setAttribute('aria-label', 'Kapat'); x.onclick = closeViewer;
    const t = el('b'); t.textContent = title || '';
    top.append(x, t);
    if (onShare) { const s = el('button', 'icon-btn', svg('share')); s.type = 'button'; s.setAttribute('aria-label', 'Paylaş / kaydet'); s.onclick = onShare; top.appendChild(s); }
    const box = el('div', 'vw-box');
    const im = el('img'); im.alt = ''; im.src = src; if (name) { im.dataset.name = name; im.dataset.full = '1'; }
    box.appendChild(im);
    box.onclick = () => box.classList.toggle('full');   // dokununca gerçek boyut / sığdır
    v.replaceChildren(top, box);
    v.hidden = false;
  }
  function closeViewer() { const v = $('viewer'); v.hidden = true; v.replaceChildren(); }

  // ---------- ikonlar (masaüstüyle aynı iconview.js, dar görünüm) ----------
  let iconView = null, iconReveal = null;
  const iconCbs = [];
  const fileBytes = async f => {
    const c = await idb.get('file:' + f.id);
    if (c) return new Uint8Array(await c.arrayBuffer());
    const b = await company.getFile(f.id);
    if (b && b.length <= 12e6) idb.set('file:' + f.id, new Blob([b]));
    return b;
  };
  async function shareFile(bytes, name, type) {
    if (Files && Share) {
      const path = 'paylas/' + safeFile(name);
      await Files.writeFile({ path, data: b64(bytes), directory: 'CACHE', recursive: true });
      const { uri } = await Files.getUri({ path, directory: 'CACHE' });
      await Share.share({ title: name, files: [uri] }).catch(() => {});   // vazgeçilince hata verir
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: type || 'application/octet-stream' })); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
  }
  async function uploadIconFile(id, bytes, name, type) {
    if (!company || !company.canImages()) return { error: 'Ekibe bağlı değilsin' };
    bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    if (!bytes.length) return { error: 'Dosya boş' };
    if (bytes.length > 10 * 1024 * 1024) return { error: 'Dosya çok büyük (en fazla 10 MB). Büyük dosyalar için Drive linki alanını kullan.' };
    const ic = company.iconsState().find(x => x.id === id);
    if (!ic) return { error: 'İkon bulunamadı' };
    const fid = newId(), ext = String(name || '').split('.').pop().toLowerCase();
    let img = '';
    if (/^(png|jpe?g|webp|gif|bmp)$/.test(ext)) { const r = await addImage(new Blob([bytes], { type: type || mimeOf('x.' + ext) }), ext).catch(() => null); if (r && r.name) img = r.name; }
    const ok = await company.putFile(fid, bytes, type || '', name).catch(() => false);
    if (!ok) return { error: 'Dosya gönderilemedi (bağlantı yok olabilir). Tekrar dene.' };
    idb.set('file:' + fid, new Blob([bytes], { type: type || '' }));
    const now = company.iconsState().find(x => x.id === id) || ic;
    const v = now.files.length ? Math.max(...now.files.map(f => f.v)) + 1 : 1;
    company.iconFileMeta(id, fid, { name: safeFile(name), v, size: bytes.length, type: String(type || ''), ...(img ? { img } : {}) });
    return { ok: true, id: fid, v };
  }
  // silinen final dosyaların baytları "Geri al" süresi geçince silinir (uygulama kapansa da sonra)
  async function purgeFiles() {
    const tr = LS.get(K.ftrash, {}); if (!company || !company.canImages() || st.status !== 'online') return;
    const live = new Set(company.iconsState().flatMap(ic => ic.files.map(f => f.id)));
    let changed = false;
    for (const [fid, en] of Object.entries(tr)) {
      if (!en || live.has(fid)) { delete tr[fid]; changed = true; continue; }
      if (Date.now() - (Number(en.at) || 0) < 20000) continue;
      if (await company.deleteFile(fid)) { delete tr[fid]; changed = true; idb.del('file:' + fid); }
    }
    if (changed) LS.set(K.ftrash, tr);
  }
  const iconApi = {
    iconsGet: async () => (company ? company.iconsState() : []),
    iconTrashGet: async () => (company ? company.iconTrashState() : []),
    onIcons: cb => iconCbs.push(cb),
    onIconReveal: cb => { iconReveal = cb; }, onIconFolder: () => {}, onIconProgress: () => {},
    iconFolder: async () => ({ folder: '' }), iconPickFolder: async () => null, iconOpenFolder: () => {}, iconImport: async () => null,
    iconPatch: (id, f) => company.iconPatch(id, f),
    iconGroupColor: (g, c) => company.iconGroupColor(g, c),
    iconCreate: async f => { const id = newId(); return company.iconPatch(id, { group: 'Interactables', ...(f || {}) }, { create: true }) ? id : null; },
    iconDelete: id => company.iconDelete(id),
    iconRestore: async id => (company.iconRestore(id) ? { ok: true } : { error: 'Geri getirilemedi' }),
    iconPurge: async ids => {
      let n = 0;
      for (const id of Array.isArray(ids) ? ids : [ids]) {
        const fids = company.iconPurge(id);
        if (!fids) continue;
        n++;
        const tr = LS.get(K.ftrash, {}); for (const fid of fids) tr[fid] = { icon: id, at: 0 }; LS.set(K.ftrash, tr);
      }
      setTimeout(purgeFiles, 500);
      return n ? { ok: true, n } : { error: 'Bulunamadı' };
    },
    iconChat: (id, text, images) => company.iconChatAdd(id, text, images),
    iconChatDelete: (id, mid) => company.iconChatDelete(id, mid),
    iconChatRestore: (id, m) => company.iconChatRestore(id, m),
    iconFileDelete: async (id, fid) => {
      const f = company.iconFileDelete(id, fid);
      if (!f) return { error: 'Dosya bulunamadı' };
      const tr = LS.get(K.ftrash, {}); tr[fid] = { icon: id, at: Date.now(), meta: f }; LS.set(K.ftrash, tr);
      setTimeout(purgeFiles, 21000);
      return { ok: true, v: f.v, name: f.name };
    },
    iconFileRestore: async (id, fid) => {
      const tr = LS.get(K.ftrash, {}), en = tr[fid];
      if (!en || en.icon !== id || !en.meta) return { error: 'Artık geri alınamıyor' };
      if (!company.iconFileRestore(id, en.meta)) return { error: 'Geri alınamadı (ikon silinmiş olabilir)' };
      delete tr[fid]; LS.set(K.ftrash, tr);
      return { ok: true };
    },
    iconUpload: (id, bytes, name, type) => uploadIconFile(id, bytes, name, type),
    // "Yükle": telefonda dosya seçici (her tür dosya)
    iconPickUpload: id => new Promise(res => {
      const inp = document.createElement('input'); inp.type = 'file'; inp.multiple = true;
      inp.onchange = async () => {
        const out = [];
        for (const f of inp.files) {
          toast(`${f.name} yükleniyor…`, null, null, 60000);
          out.push(await uploadIconFile(id, new Uint8Array(await f.arrayBuffer()), f.name, f.type || ''));
        }
        res(out);
      };
      inp.click();
    }),
    iconOpenFile: async (id, fid) => {
      const ic = company.iconsState().find(x => x.id === id), f = ic && ic.files.find(x => x.id === fid);
      if (!f) return { error: 'Dosya bulunamadı' };
      toast('Dosya açılıyor…', null, null, 15000);
      const bytes = await fileBytes(f).catch(() => null);
      if (!bytes) return { error: 'Dosya indirilemedi (bağlantı yok olabilir)' };
      $('toast').classList.remove('show');
      if (/^image\/(png|jpe?g|webp|gif|bmp)$/i.test(f.type) || /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name)) {   // telefonda gösterilebilen resimler; PSD vb. paylaş menüsüyle açılır
        openViewer(URL.createObjectURL(new Blob([bytes], { type: f.type || mimeOf(f.name) })), `v${f.v} · ${f.name}`, null, () => shareFile(bytes, f.name, f.type));
      } else await shareFile(bytes, f.name, f.type);
      return { ok: true };
    },
    openLink: url => openExternal(url),
    openRef: src => openViewer(src, 'Resim'),
    companyImage: (bytes, ext) => addImage(bytes, ext)
  };
  function ensureIcons() {
    if (iconView) return;
    iconView = KenarIconView.create({
      api: iconApi, $, esc, imgSrc, thumbSrc, toast, Icons, BOARD: false, sideGroups: false, mobile: true,
      host: $('iconView'), menuEl: $('icMenu'), hideMenus, showMenu,
      myUid, myName,
      isReady: () => !!(company && company.auth), isActive: () => view === 'icons',
      goTeam: () => go('settings'), show: () => go('icons'), openBig: () => {}, confirm: confirmBox,
      onChange: () => { renderDrawer(); renderChrome(); }
    });
  }
  // ---------- Kişisel › İkonlarım: kullanıcının kendi Google Drive'ında (bilgisayardaki İkonlarım'la aynı veri) ----------
  // Google girişi Android'in kendi izin penceresiyle (NomadGoogle eklentisi) yapılır; liste ve dosyalar drive.js ile
  // Drive'a yazılır. Hesap anahtarı bilgisayardakiyle aynı hesaplanır, böylece iki cihaz aynı listeyi görür.
  const ND = window.NomadDrive;
  const DRIVE_ROOT = window.__NOMAD_DRIVE_ROOT || undefined;
  const USERINFO = window.__NOMAD_USERINFO || 'https://www.googleapis.com/oauth2/v3/userinfo';
  const PFILE_MAX = 50 * 1024 * 1024;   // telefonda bellekte tutulduğu için bilgisayardakinden küçük
  let gAcct = LS.get(K.google, null);   // { email }
  let gTok = null, gTokAt = 0, gBusy = false, pSyncSt = null;
  let piconView = null;
  const piconCbs = [];
  const gErr = e => String((e && (e.code || e.message)) || e || '');
  // Google hizmetleri eski (geri alınmış / süresi dolmuş) anahtarı önbellekte tutar; silinmeden yenisi gelmez
  let gClearing = null;
  function gClearToken(tok) {
    if (!tok || !GPlug || typeof GPlug.clearToken !== 'function') return Promise.resolve();
    const p = Promise.resolve(GPlug.clearToken({ token: tok })).catch(() => {});
    gClearing = Promise.all([gClearing, p]).then(() => {});
    return gClearing;
  }
  async function gAuthorize(interactive, account) {
    if (!GPlug) throw Object.assign(new Error('Google girişi bu telefonda kullanılamıyor.'), { userError: true });
    if (gClearing) await gClearing;
    const acct = account || (gAcct && gAcct.email) || '';
    const r = await GPlug.authorize(acct ? { interactive, account: acct } : { interactive });
    if (!r || !r.accessToken) throw new Error('Google erişim anahtarı gelmedi');
    gTok = r.accessToken; gTokAt = Date.now();
    return gTok;
  }
  // Drive'ın istediği anahtar: 45 dakikada bir sessizce yenilenir (izin bir kez verildiyse pencere açılmaz)
  async function gToken() {
    if (gTok && Date.now() - gTokAt < 45 * 60e3) return gTok;
    try { return await gAuthorize(false); }
    catch (e) { if (/NEEDS_CONSENT/.test(gErr(e))) googleLost(); throw e; }
  }
  const gInvalidate = () => { if (gTok) gClearToken(gTok); gTok = null; };
  // hesabın iznini geri al: önce Android'in kendi yolu (önbelleği de temizler); olmazsa anahtarı silip web adresinden
  function gForget(email, tok) {
    const p = (async () => {
      if (GPlug && typeof GPlug.revoke === 'function' && email) {
        try { await GPlug.revoke({ account: email }); return; } catch {}
      }
      await gClearToken(tok);
      // yanıtı okunmaz; Google bu adreste tarayıcıya yanıt izni vermiyor
      if (tok) fetch((window.__NOMAD_REVOKE || 'https://oauth2.googleapis.com/revoke') + '?token=' + encodeURIComponent(tok), { method: 'POST', mode: 'no-cors' }).catch(() => {});
    })();
    gClearing = Promise.all([gClearing, p]).then(() => {}, () => {});   // yeni giriş bu bitince anahtar ister
    return gClearing;
  }
  async function keyOf(email) {
    const h = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(email || '').toLowerCase()))));
    return 'p' + h.slice(0, 30);
  }
  const piconReady = () => !!(psync && psync.status === 'online');
  // ---- profil: ekipte görünen ad Google hesabına bağlı, Drive'da (bilgisayarla aynı ad → aynı kişi) ----
  let pacct = '', profileName = LS.get(K.lastName, ''), profileSeen = 0, profileKnown = false;
  const emailName = () => { const e = String((gAcct && gAcct.email) || '').split('@')[0]; return e ? e[0].toLocaleUpperCase('tr') + e.slice(1) : 'Ben'; };
  const profileUrl = () => `https://kisisel.nomadapp/teams/${pacct}/profile.json`;
  async function setProfileName(n) {
    n = String(n || '').trim().slice(0, 40);
    if (!n) return;
    profileName = n; profileKnown = true; LS.set(K.lastName, n);
    if (pbackend) await pbackend.fetch(profileUrl(), { method: 'PATCH', body: JSON.stringify({ name: n, at: Date.now() }) }).catch(() => {});
  }
  async function syncProfile() {
    if (!pbackend || !(pbackend.status().lastSync > 0)) return;
    try {
      const p = await (await pbackend.fetch(profileUrl())).json();
      if (p && typeof p.name === 'string' && p.name.trim()) {
        profileName = p.name; profileKnown = true; LS.set(K.lastName, p.name);
        if (company && company.auth && company.auth.name !== p.name) { company.setName(p.name); renderDrawer(); }
      } else await setProfileName((company && company.auth && company.auth.name) || emailName());
      if (!$('join').hidden && $('join').dataset.step === 'code') updateWhoAmI();
    } catch {}
  }
  async function startPersonal() {
    if (!gAcct || psync || !ND) return;
    const account = await keyOf(gAcct.email), tag = account.slice(1, 13);
    if (psync || !gAcct) return;
    pacct = account;
    const drive = new ND.DriveClient({ getToken: gToken, invalidate: gInvalidate, root: DRIVE_ROOT });
    pbackend = new ND.DriveBackend({
      drive, pollMs: window.__NOMAD_DRIVE_POLL || 30000, debounceMs: window.__NOMAD_DRIVE_DEBOUNCE || 1500,
      store: { load: () => LS.get(K.pdrive + tag, null), save: v => LS.set(K.pdrive + tag, v) }
    });
    pbackend.on('status', s => {
      pSyncSt = s; if (view === 'picons') renderChrome();
      if (s && s.lastSync && s.lastSync !== profileSeen) { profileSeen = s.lastSync; syncProfile(); }
    });
    const cacheK = K.pcache + tag;
    psync = new C.CompanySync({
      fetchImpl: pbackend.fetch, presenceEveryMs: 1e9,
      store: {
        loadAuth: () => LS.get(cacheK, {}).auth || null, saveAuth: a => LS.set(cacheK, { ...LS.get(cacheK, {}), auth: a }), clearAuth: () => {},
        loadCache: () => LS.get(cacheK, {}).cache || null, saveCache: c => LS.set(cacheK, { ...LS.get(cacheK, {}), cache: c })
      }
    });
    psync.on('icons', (list, trash) => { piconCbs.forEach(cb => cb(list, trash || [])); renderDrawer(); if (view === 'picons') renderChrome(); });
    psync.on('data', d => {
      pui = d || pui;
      if (view === 'notes') renderTeam();
      if (ed && board === 'mine') refreshEditor();
      renderDrawer(); if (view === 'notes') renderChrome();
    });
    let wasReady = false;
    psync.on('status', () => {
      const r = piconReady();
      if (r && !wasReady) { retryUploads(true); retryImages(); purgePersonal(); }
      if (r !== wasReady && view === 'picons') { ensurePicons(); piconView.render(); }
      if (r !== wasReady && view === 'notes') { pui = psync.uiState(); renderTeam(); }
      wasReady = r; renderDrawer(); if (view === 'picons') renderChrome();
    });
    psync.configure({ databaseURL: 'https://kisisel.nomadapp', team: account });
    pbackend.start();
    psync.join(myName() || gAcct.email.split('@')[0] || 'Ben').catch(() => {});
  }
  function stopPersonal() {
    if (psync) { try { psync.stop(); } catch {} }
    if (pbackend) { try { pbackend.stop(); } catch {} }
    psync = null; pbackend = null; pSyncSt = null; profileSeen = 0; profileKnown = false;
    pui = { tabs: [], trash: [], templates: [], roster: [] };
    if (ed && board === 'mine') { ed.isNew = false; closeEditor(); }
    piconCbs.forEach(cb => cb([], []));
  }
  function googleLost() {
    if (!gAcct) return;
    stopPersonal(); gAcct = null; gTok = null; LS.del(K.google);
    toast('Google oturumu kapandı; tekrar giriş yap.', null, null, 6000);
    showLogin();
    if (view === 'picons') { ensurePicons(); piconView.render(); }
    if (view === 'notes') renderTeam();
    renderDrawer();
  }
  async function googleConnect() {
    if (gBusy) return;
    gBusy = true; if (view === 'picons') { ensurePicons(); piconView.render(); } if (view === 'notes') renderTeam();
    try {
      // önce hesap seçilir (yanlış hesapla girip çıkınca başka hesap seçilebilsin); eski telefon sürümünde pencere yok
      let chosen = '';
      if (typeof GPlug.chooseAccount === 'function') chosen = String(((await GPlug.chooseAccount()) || {}).email || '');
      const who = async tok => { const r = await fetch(USERINFO, { headers: { Authorization: 'Bearer ' + tok } }); return { ok: r.ok, st: r.status, email: r.ok ? String((await r.json()).email || '') : '' }; };
      let tok = await gAuthorize(true, chosen), u = await who(tok);
      if (!u.email && (u.st === 401 || u.st === 403)) {   // önbellekteki eski anahtar: sil, yenisini al
        await gClearToken(tok); gTok = null;
        tok = await gAuthorize(true, chosen); u = await who(tok);
      }
      if (!u.email && (u.st === 401 || u.st === 403) && chosen && typeof GPlug.revoke === 'function') {   // hâlâ reddediliyor: izni sıfırla, yeniden sor
        try { await GPlug.revoke({ account: chosen }); } catch {}
        gTok = null;
        tok = await gAuthorize(true, chosen); u = await who(tok);
      }
      const email = u.email;
      if (!email) throw Object.assign(new Error(`Google hesabının e-posta adresi alınamadı (kod ${u.st}, sürüm ${NOMAD.version}).`), { userError: true });
      gAcct = { email }; LS.set(K.google, gAcct);
      await startPersonal();
      toast('Google hesabınla giriş yapıldı: ' + email);
      if (!$('join').hidden) { if (company && company.auth) { $('join').hidden = true; go(['team', 'notes', 'icons', 'picons', 'settings'].includes(view) ? view : 'team'); } else showJoin(); }
    } catch (e) {
      if (!/CANCEL/i.test(gErr(e))) toast(e && e.userError ? e.message : 'Google bağlantısı kurulamadı. İnternetini kontrol edip tekrar dene.', null, null, 6000);
    } finally {
      gBusy = false;
      if (view === 'picons') { ensurePicons(); piconView.render(); renderChrome(); }
      if (view === 'notes') renderTeam();
      renderDrawer();
    }
  }
  async function googleDisconnect() {
    const tok = gTok, email = (gAcct && gAcct.email) || '';
    stopPersonal(); gAcct = null; gTok = null; LS.del(K.google);
    gForget(email, tok);   // izin ve telefonun önbelleğindeki anahtar gitsin (yoksa sonraki girişte eski anahtar geri verilir)
    showLogin();
    if (view === 'picons') { ensurePicons(); piconView.render(); renderChrome(); }
    if (view === 'notes') renderTeam();
    renderDrawer();
  }
  const pSyncText = () => { const s = pSyncSt; return !s ? '' : s.status === 'syncing' ? 'Eşitleniyor…' : s.status === 'offline' ? (s.dirty ? 'Drive’a ulaşılamadı · değişiklikler bekliyor' : 'Drive’a ulaşılamadı') : s.lastSync ? 'Drive ile eşit · ' + ago(s.lastSync) : 'Henüz eşitlenmedi'; };
  function renderPiconGate(host) {
    const e = el('div', 'empty ic-gate pic-gate');
    const b = (label, cls, fn) => { const x = el('button', 'btn' + (cls ? ' ' + cls : '')); x.type = 'button'; x.textContent = label; x.onclick = fn; return x; };
    if (!GPlug) e.innerHTML = '<b>İkonlarım</b><br>Kişisel ikon takibi: liste, notlar ve dosyalar senin Google Drive’ında durur.<br><br>Bu telefonda Google girişi kullanılamıyor.';
    else if (gAcct) e.innerHTML = '<b>Yükleniyor…</b><br>Google Drive’ından ikon listen getiriliyor.';
    else if (gBusy) e.innerHTML = '<b>Google izin penceresi açıldı.</b><br>Hesabını seçip izin verince buraya döner.';
    else {
      e.innerHTML = '<b>İkonlarım Google Drive’ında durur.</b><br>İkon listen, notların ve dosyaların kendi Google Drive’ına kaydedilir; bilgisayarındaki İkonlarım’la aynıdır.'
        + '<br><small>Bilgisayarda bağladığın Google hesabını seç. NomadApp yalnızca kendi oluşturduğu dosyaları görebilir.</small>';
      e.append(el('br'), b('Google ile bağlan', 'primary', () => googleConnect()));
    }
    host.replaceChildren(e);
  }
  // Kişisel notlar: Google bağlı değilken / yüklenirken
  function renderMineGate(box) {
    const e = el('div', 'empty ic-gate pic-gate');
    if (!GPlug) e.innerHTML = '<b>Kişisel notlar</b><br>Bu telefonda Google girişi kullanılamıyor.';
    else if (gAcct) e.innerHTML = '<b>Yükleniyor…</b><br>Kişisel notların Google Drive’ından getiriliyor.';
    else if (gBusy) e.innerHTML = '<b>Google izin penceresi açıldı.</b><br>Hesabını seçip izin verince buraya döner.';
    else {
      e.innerHTML = '<b>Kişisel notların Google Drive’ında eşitlenir.</b><br>Bilgisayardaki Kişisel panon (sütunlar ve kartlar) burada da görünür ve düzenlenebilir.'
        + '<br><small>Bilgisayarda bağladığın Google hesabını seç. Bilgisayarda da İkonlarım › Google ile bağlan yapılmış olmalı.</small>';
      const b = el('button', 'btn primary'); b.type = 'button'; b.textContent = 'Google ile bağlan'; b.onclick = () => googleConnect();
      e.append(el('br'), b);
    }
    box.replaceChildren(e);
  }
  function piconAccountMenu(m, item) {
    m.appendChild(el('div', 'label', 'GOOGLE HESABI'));
    const info = el('div', 'ic-folder-info'); info.textContent = (gAcct && gAcct.email) || '—'; m.appendChild(info);
    const line = el('div', 'ic-folder-info pic-sync'); line.textContent = pSyncText(); m.appendChild(line);
    item('history', 'Şimdi eşitle', () => { if (pbackend) pbackend.sync(); toast('Eşitleniyor…'); });
    item('external', 'Drive’da aç', () => openExternal('https://drive.google.com/drive/search?q=NomadApp'));
    item('x', 'Google bağlantısını kes', () => confirmBox('Google bağlantısı kesilsin mi? İkonların Drive’ında kalır; tekrar bağlanınca geri gelir.', googleDisconnect, { title: 'Bağlantıyı kes', ok: 'Kes' }), 'danger');
  }
  // dosyalar: Drive'a yüklenir, telefonda da önbellekte bir kopya
  async function pFileBytes(f) {
    const c = await idb.get('file:' + f.id);
    if (c) return new Uint8Array(await c.arrayBuffer());
    const b = await psync.getFile(f.id);
    if (b && b.length <= 12e6) idb.set('file:' + f.id, new Blob([b]));
    return b;
  }
  async function pUpload(id, bytes, name, type) {
    if (!piconReady()) return { error: 'Google hesabı bağlı değil' };
    bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    if (!bytes.length) return { error: 'Dosya boş' };
    if (bytes.length > PFILE_MAX) return { error: 'Dosya çok büyük (telefonda en fazla 50 MB; büyükleri bilgisayardan yükle).' };
    const ic = psync.iconsState().find(x => x.id === id);
    if (!ic) return { error: 'İkon bulunamadı' };
    const fid = newId(), ext = String(name || '').split('.').pop().toLowerCase();
    let img = '';
    if (/^(png|jpe?g|webp|gif|bmp)$/.test(ext)) { const r = await addImage(new Blob([bytes], { type: type || mimeOf('x.' + ext) }), ext, psync).catch(() => null); if (r && r.name) img = r.name; }
    if (!(await psync.putFile(fid, bytes, '', safeFile(name)).catch(() => false))) return { error: 'Drive’a yüklenemedi (bağlantı yok olabilir). Tekrar dene.' };
    if (bytes.length <= 12e6) idb.set('file:' + fid, new Blob([bytes], { type: type || '' }));
    const now = psync.iconsState().find(x => x.id === id) || ic;
    const v = now.files.length ? Math.max(...now.files.map(f => f.v)) + 1 : 1;
    psync.iconFileMeta(id, fid, { name: safeFile(name), v, size: bytes.length, type: '', ...(img ? { img } : {}) });
    return { ok: true, id: fid, v };
  }
  async function purgePersonal() {
    const tr = LS.get(K.pftrash, {}); if (!piconReady()) return;
    const live = new Set(psync.iconsState().flatMap(ic => ic.files.map(f => f.id)));
    let changed = false;
    for (const [fid, en] of Object.entries(tr)) {
      if (!en || live.has(fid)) { delete tr[fid]; changed = true; continue; }
      if (Date.now() - (Number(en.at) || 0) < 20000) continue;
      if (await psync.deleteFile(fid).catch(() => false)) { delete tr[fid]; changed = true; idb.del('file:' + fid); }
    }
    if (changed) LS.set(K.pftrash, tr);
  }
  const P = () => psync;
  const piconApi = {
    iconsGet: async () => (P() ? P().iconsState() : []),
    iconTrashGet: async () => (P() ? P().iconTrashState() : []),
    onIcons: cb => piconCbs.push(cb),
    onIconReveal: () => {}, onIconFolder: () => {}, onIconProgress: () => {},
    iconFolder: async () => null, iconPickFolder: async () => null, iconOpenFolder: () => {}, iconImport: async () => null,
    iconPatch: (id, f) => P() && P().iconPatch(id, f),
    iconGroupColor: (g, c) => P() && P().iconGroupColor(g, c),
    iconCreate: async f => { if (!P()) return null; const id = newId(); return P().iconPatch(id, { group: 'Genel', ...(f || {}) }, { create: true }) ? id : null; },
    iconDelete: id => P() && P().iconDelete(id),
    iconRestore: async id => (P() && P().iconRestore(id) ? { ok: true } : { error: 'Geri getirilemedi' }),
    iconPurge: async ids => {
      if (!P()) return { error: 'Google hesabı bağlı değil' };
      let n = 0;
      for (const id of Array.isArray(ids) ? ids : [ids]) {
        const fids = P().iconPurge(id);
        if (!fids) continue;
        n++;
        const tr = LS.get(K.pftrash, {}); for (const fid of fids) tr[fid] = { icon: id, at: 0 }; LS.set(K.pftrash, tr);
      }
      setTimeout(purgePersonal, 500);
      return n ? { ok: true, n } : { error: 'Bulunamadı' };
    },
    iconChat: (id, text, images) => P() && P().iconChatAdd(id, text, images),
    iconChatDelete: (id, mid) => P() && P().iconChatDelete(id, mid),
    iconChatRestore: (id, m) => P() && P().iconChatRestore(id, m),
    iconFileDelete: async (id, fid) => {
      const f = P() && P().iconFileDelete(id, fid);
      if (!f) return { error: 'Dosya bulunamadı' };
      const tr = LS.get(K.pftrash, {}); tr[fid] = { icon: id, at: Date.now(), meta: f }; LS.set(K.pftrash, tr);
      setTimeout(purgePersonal, 21000);
      return { ok: true, v: f.v, name: f.name };
    },
    iconFileRestore: async (id, fid) => {
      const tr = LS.get(K.pftrash, {}), en = tr[fid];
      if (!en || en.icon !== id || !en.meta) return { error: 'Artık geri alınamıyor' };
      if (!P() || !P().iconFileRestore(id, en.meta)) return { error: 'Geri alınamadı (ikon silinmiş olabilir)' };
      delete tr[fid]; LS.set(K.pftrash, tr);
      return { ok: true };
    },
    iconUpload: (id, bytes, name, type) => pUpload(id, bytes, name, type),
    iconPickUpload: id => new Promise(res => {
      const inp = document.createElement('input'); inp.type = 'file'; inp.multiple = true;
      inp.onchange = async () => {
        const out = [];
        for (const f of inp.files) {
          toast(`${f.name} Drive’a yükleniyor…`, null, null, 120000);
          out.push(await pUpload(id, new Uint8Array(await f.arrayBuffer()), f.name, f.type || ''));
        }
        $('toast').classList.remove('show');
        res(out);
      };
      inp.click();
    }),
    iconOpenFile: async (id, fid) => {
      const ic = P() && P().iconsState().find(x => x.id === id), f = ic && ic.files.find(x => x.id === fid);
      if (!f) return { error: 'Dosya bulunamadı' };
      toast('Dosya açılıyor…', null, null, 30000);
      const bytes = await pFileBytes(f).catch(() => null);
      if (!bytes) return { error: 'Dosya indirilemedi (bağlantı yok olabilir)' };
      $('toast').classList.remove('show');
      if (/\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name)) openViewer(URL.createObjectURL(new Blob([bytes], { type: mimeOf(f.name) })), `v${f.v} · ${f.name}`, null, () => shareFile(bytes, f.name, ''));
      else await shareFile(bytes, f.name, '');
      return { ok: true };
    },
    openLink: url => openExternal(url),
    openRef: src => openViewer(src, 'Resim'),
    companyImage: (bytes, ext) => addImage(bytes, ext, psync)
  };
  function ensurePicons() {
    if (piconView) return;
    piconView = KenarIconView.create({
      api: piconApi, $, esc, imgSrc, thumbSrc, toast, Icons, BOARD: false, sideGroups: false, mobile: true,
      host: $('iconView'), menuEl: $('icMenu'), hideMenus, showMenu,
      personal: true, storePrefix: 'p:', fileMax: PFILE_MAX,
      myUid: () => '', myName: () => myName() || ((gAcct && gAcct.email) || '').split('@')[0] || 'Ben',
      isReady: piconReady, isActive: () => view === 'picons',
      goTeam: () => googleConnect(), show: () => go('picons'), openBig: () => {}, confirm: confirmBox,
      gate: renderPiconGate, accountMenu: piconAccountMenu,
      onChange: () => { renderDrawer(); renderChrome(); }
    });
  }
  let menuOpen = false;
  function showMenu(m, anchor) {
    m.hidden = false; m.classList.add('show'); menuOpen = true;
    const r = anchor.getBoundingClientRect(), w = Math.min(window.innerWidth - 16, Math.max(220, m.offsetWidth));
    m.style.left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8)) + 'px';
    m.style.top = Math.min(r.bottom + 4, window.innerHeight - m.offsetHeight - 8) + 'px';
  }
  function hideMenus() { const m = $('icMenu'); m.classList.remove('show'); m.hidden = true; menuOpen = false; }
  document.addEventListener('pointerdown', e => { if (menuOpen && !e.target.closest('#icMenu')) hideMenus(); }, true);

  // ---------- bildirimler (uygulama açıkken ya da arka planda çalışırken) ----------
  const STEP_NAMES = { ref: 'Referans iletildi', started: 'Başlandı', drawn: 'Çizildi', painted: 'Boyandı', ingame: 'Oyuna eklendi', revise: 'Revize geldi' };
  const STEP_EMOJI = { ref: '📎', started: '✏️', drawn: '🖊️', painted: '🎨', ingame: '🎮', revise: '🔁' };
  let notifId = Math.floor(Date.now() / 1000) % 100000;
  async function askNotify() {
    if (!Notif || LS.get(K.asked, false)) return;
    LS.set(K.asked, true);
    try { const p = await Notif.checkPermissions(); if (p.display !== 'granted') await Notif.requestPermissions(); } catch {}
  }
  function notify(title, text, target) {
    if (document.visibilityState === 'visible') { toast(title, target ? 'Göster' : null, target ? () => openTarget(target) : null, 7000, text); return; }
    if (!Notif) return;
    Notif.schedule({ notifications: [{ id: notifId++, title, body: text || '', extra: target || null, smallIcon: 'ic_stat_nomad' }] }).catch(() => {});
  }
  function openTarget(t) {
    if (!t) return;
    if (t.icon) { go('icons'); if (iconReveal) iconReveal(t.icon); return; }
    if (t.note) { const f = findNote(t.note); if (f) { go('team', f[1].id); openEditor(t.note); } }
  }
  function onInbox(m) {
    if (!m || typeof m.note !== 'string' || !prefs().team) return;
    const f = findNote(m.note), from = String(m.from || 'Biri').slice(0, 40);
    const title = m.type === 'sticky' ? `📌 ${from} sana bir not gönderdi` : `💬 ${from} senden bahsetti`;
    notify(title, (f ? firstLine(f[0].text) + ' · ' + f[1].name : (m.preview || 'Ekip notu')), { note: m.note });
  }
  function iconActivity(list) {
    if (!myUid()) return;
    const at = LS.get(K.iconAt, null);
    if (!Number.isFinite(at)) { LS.set(K.iconAt, Date.now()); return; }
    const on = prefs().icons;
    let mark = at, shown = 0, extra = 0;
    const pop = (...a) => { if (!on) return; if (shown++ < 3) notify(...a); else extra++; };
    for (const ic of list) {
      const title = ic.nameTr || ic.name || ic.row || 'İkon';
      for (const [k, r] of Object.entries(ic.stepBy || {})) if (r.at > at && !isMe(r.by, r.byUid)) { mark = Math.max(mark, r.at); pop(`${STEP_EMOJI[k] || '✓'} ${title}: ${STEP_NAMES[k] || k}`, k === 'revise' ? `${r.by} revize istedi` : `${r.by} işaretledi`, { icon: ic.id }); }
      for (const m of ic.chat) if (m.at > at && !isMe(m.by, m.byUid)) { mark = Math.max(mark, m.at); pop(`💬 ${m.by}: ${title}`, m.text || 'Resim gönderdi', { icon: ic.id }); }
      for (const f of ic.files) if (f.at > at && !isMe(f.by, f.byUid)) { mark = Math.max(mark, f.at); pop(`📥 ${f.by} yeni dosya yükledi`, `${title} · v${f.v} · ${f.name}`, { icon: ic.id }); }
    }
    if (extra) notify(`İkonlarda ${extra} yenilik daha`, 'Hepsi İkonlar › Bildirimler’de', { icon: ':feed' });
    if (mark !== at) LS.set(K.iconAt, mark);
  }

  // ---------- güncelleme (GitHub'daki son sürüm) ----------
  function newer(a, b) {
    const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
    for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
    return false;
  }
  let updChecked = 0;
  async function checkUpdate(manual) {
    if (!NOMAD.repo) { if (manual) toast('Güncelleme adresi bilinmiyor'); return; }
    updChecked = Date.now();
    try {
      const r = await fetch(`https://api.github.com/repos/${NOMAD.repo}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      const v = String(j.tag_name || '').replace(/^v/, ''), apk = (j.assets || []).find(a => /\.apk$/i.test(a.name));
      if (apk && newer(v, NOMAD.version)) { if (manual || LS.get(K.updSkip, '') !== v) showUpdate(v, apk.browser_download_url); else if (manual) showUpdate(v, apk.browser_download_url); }
      else if (manual) toast(`NomadApp güncel (sürüm ${NOMAD.version})`);
    } catch { if (manual) toast('Güncelleme denetlenemedi (bağlantı yok olabilir)'); }
  }
  function showUpdate(v, url) {
    const b = $('updBar');
    b.replaceChildren();
    const s = el('span'); s.textContent = `NomadApp ${v} hazır`;
    const d = el('button', 'btn primary', UpdP ? 'Güncelle' : 'İndir'); d.type = 'button';
    d.onclick = async () => {
      if (!UpdP) { openExternal(url); toast('İnince bildirimdeki dosyaya dokunup Kur’a bas', null, null, 9000); return; }
      // uygulamanın içinde indir, Android'in kurulum penceresini aç: kullanıcıya yalnızca "Kur" kalır
      d.disabled = true; d.textContent = 'İniyor…';
      let sub = null;
      try { sub = await UpdP.addListener('progress', p => { if (p && Number.isFinite(p.pct)) d.textContent = `İniyor %${p.pct}`; }); } catch {}
      try {
        await UpdP.install({ url });
        toast('Açılan pencerede Kur’a bas', null, null, 9000, 'İlk seferde telefon “bu kaynaktan kuruluma izin ver” diye sorabilir: izin ver, sonra geri dön.');
      } catch {
        toast('Uygulama içinde indirilemedi; tarayıcıyla indiriliyor', null, null, 6000);
        openExternal(url);
      } finally {
        d.disabled = false; d.textContent = 'Güncelle';
        try { if (sub && sub.remove) sub.remove(); } catch {}
      }
    };
    const x = el('button', 'icon-btn', svg('x')); x.type = 'button'; x.setAttribute('aria-label', 'Sonra'); x.onclick = () => { LS.set(K.updSkip, v); b.hidden = true; };
    b.append(s, d, x); b.hidden = false;
  }

  // ---------- çekmece ve üst çubuk ----------
  function openDrawer() { body.classList.add('drawer-open'); renderDrawer(); }
  function closeDrawer() { body.classList.remove('drawer-open'); }
  $('menuBtn').innerHTML = svg('menu');
  $('menuBtn').onclick = openDrawer;
  $('scrim').onclick = closeDrawer;
  function statusText() {
    const s = st.status;
    return s === 'online' ? 'Bağlı' : s === 'connecting' ? 'Bağlanıyor…' : s === 'denied' ? 'Ekibe ulaşılamadı' : s === 'offline' || s === 'error' ? 'Çevrimdışı · yeniden deneniyor' : 'Bağlı değil';
  }
  function renderDrawer() {
    const d = $('drawer');
    if (!body.classList.contains('drawer-open') && d.childElementCount) return;   // kapalıyken açılınca çizilir
    const out = [];
    const head = el('div', 'dr-head', '<img class="dr-logo" src="logo.png" alt=""><div class="dr-who"><b></b><small></small></div>');
    head.querySelector('b').textContent = myName() || 'NomadApp'; head.querySelector('small').textContent = 'NomadApp · ' + statusText();
    out.push(head);
    const row = (icon, dot, label, cnt, on, fn, has) => {
      const b = el('button', 'dr-row' + (on ? ' on' : '') + (has ? ' has' : '')); b.type = 'button';
      b.innerHTML = (dot ? `<i class="dot" style="background:${esc(dot)}"></i>` : svg(icon)) + '<span class="nm"></span><span class="cnt"></span>';
      b.querySelector('.nm').textContent = label; b.querySelector('.cnt').textContent = cnt || '';
      b.onclick = () => { closeDrawer(); fn(); };
      out.push(b);
    };
    out.push(el('div', 'dr-sec', 'Ekip'));
    const open = t => t.notes.filter(n => !isComplete(n)).length;
    const urgent = ui.tabs.reduce((s, t) => s + t.notes.filter(n => n.urgent && !isComplete(n)).length, 0);
    const mine = ui.tabs.reduce((s, t) => s + t.notes.filter(n => isMine(n) && !isComplete(n)).length, 0);
    row('flag', '', 'Acil', urgent, view === 'team' && teamSel === ':urgent', () => go('team', ':urgent'));
    row('user', '', 'Bana atananlar', mine, view === 'team' && teamSel === ':mine', () => go('team', ':mine'));
    ui.tabs.forEach(t => row('', t.color || 'var(--team)', t.name, open(t), view === 'team' && teamSel === t.id, () => go('team', t.id)));
    out.push(el('div', 'dr-sec', 'İkonlar'));
    ensureIcons();
    const c = iconView.counts(), cur = iconView.group, mode = iconView.mode;
    const iv = (g, fn) => () => { go('icons'); fn(g); };
    row('palette', '', 'Tümü', c.all, view === 'icons' && cur === 'all' && mode !== 'feed' && mode !== 'trash', iv('all', g => iconView.setGroup(g)));
    iconView.groups().forEach(g => row('', iconView.groupColor(g) || '#8E6FD8', g, c['g:' + g], view === 'icons' && cur === g && mode !== 'feed' && mode !== 'trash', iv(g, x => iconView.setGroup(x))));
    row('bell', '', 'Bildirimler', c.events, view === 'icons' && mode === 'feed', iv(null, () => iconView.openFeed()), c.events > 0);
    row('trash', '', 'Çöp kutusu', c.trash, view === 'icons' && mode === 'trash', iv(null, () => iconView.openTrash()));
    out.push(el('div', 'dr-sec', 'Kişisel'));
    if (piconReady() && pui.tabs.length) pui.tabs.forEach(t => row('', t.color || 'var(--accent)', t.name, t.notes.filter(n => !isComplete(n)).length, view === 'notes' && teamSel === t.id, () => go('notes', t.id)));
    else row('sticky', '', 'Notlarım', piconReady() ? '' : (gAcct ? '' : 'Google'), view === 'notes', () => go('notes'));
    ensurePicons();
    const pc = piconView.counts(), pcur = piconView.group, pmode = piconView.mode, pon = view === 'picons';
    const pv = fn => () => { go('picons'); fn(); };
    row('palette', '', 'İkonlarım', piconReady() ? pc.all : (gAcct ? '' : 'Google'), pon && pcur === 'all' && pmode !== 'trash', pv(() => piconView.setGroup('all')));
    if (piconReady()) {
      piconView.groups().forEach(g => row('', piconView.groupColor(g) || '#E2B062', g, pc['g:' + g], pon && pcur === g && pmode !== 'trash', pv(() => piconView.setGroup(g))));
      row('trash', '', 'Çöp kutusu', pc.trash, pon && pmode === 'trash', pv(() => piconView.openTrash()));
    }
    out.push(el('div', 'dr-fill'));
    row('settings', '', 'Ayarlar', '', view === 'settings', () => go('settings'));
    d.replaceChildren(...out);
  }
  function renderChrome() {
    const dot = $('netDot');
    dot.className = st.status === 'online' ? 'online' : st.status === 'connecting' ? 'connecting' : '';
    dot.title = statusText();
    let title = 'NomadApp', sub = '';
    const acts = $('topActs'); acts.replaceChildren();
    if (view === 'notes') {
      const t = tabOf(teamSel); title = t ? t.name : 'Notlarım';
      const items = piconReady() ? teamItems() : [], open = items.filter(([n]) => !isComplete(n)).length;
      sub = !piconReady() ? 'Kişisel · Google Drive' : 'Kişisel · ' + open + ' açık';
    } else if (view === 'team') {
      if (teamSel === ':urgent') title = 'Acil';
      else if (teamSel === ':mine') title = 'Bana atananlar';
      else { const t = tabOf(teamSel); title = t ? t.name : 'Ekip'; }
      const items = teamItems(), open = items.filter(([n]) => !isComplete(n)).length, done = items.length - open;
      sub = st.status !== 'online' && st.status !== 'connecting' ? statusText() : `${open} açık` + (done && teamSel[0] !== ':' ? ` · ${done} bitti` : '');
    } else if (view === 'icons') {
      title = 'İkonlar';
      sub = iconView ? (iconView.mode === 'feed' ? 'Bildirimler' : iconView.mode === 'trash' ? 'Çöp kutusu' : iconView.group !== 'all' ? iconView.group : '') : '';
    } else if (view === 'picons') {
      title = 'İkonlarım';
      sub = !gAcct ? 'Kişisel · Google Drive' : !piconReady() ? (gAcct.email || '') : piconView && piconView.mode === 'trash' ? 'Çöp kutusu' : piconView && piconView.group !== 'all' ? piconView.group : pSyncText();
    } else title = 'Ayarlar';
    $('titleText').textContent = title; $('titleSub').textContent = sub;
    let fab = $('fab');
    const showFab = (view === 'team' || (view === 'notes' && piconReady())) && teamSel && teamSel[0] !== ':' && !!tabOf(teamSel);
    if (showFab && !fab) {
      fab = el('button', 'fab', svg('plus')); fab.id = 'fab'; fab.type = 'button'; fab.setAttribute('aria-label', 'Kart ekle');
      fab.onclick = () => addCard(teamSel);
      $('app').appendChild(fab);
    }
    if (fab) fab.hidden = !showFab;
  }
  function go(v, sel) {
    const nb = v === 'notes' ? 'mine' : v === 'team' ? 'team' : board;
    if (nb !== board) {
      if (ed) closeEditor();
      board = nb; teamSel = LS.get(selKey(), null); $('teamView').scrollTop = 0;
    }
    view = v; LS.set(K.view, v);
    if ((v === 'team' || v === 'notes') && sel !== undefined) { teamSel = sel; LS.set(selKey(), sel); $('teamView').scrollTop = 0; }
    $('teamView').classList.toggle('on', v === 'team' || v === 'notes');
    $('iconView').classList.toggle('on', v === 'icons' || v === 'picons');
    $('setView').classList.toggle('on', v === 'settings');
    if (v === 'icons') { ensureIcons(); iconView.render(); }
    if (v === 'picons') { ensurePicons(); piconView.render(); }
    if (v === 'team' || v === 'notes') renderTeam();
    if (v === 'settings') renderSettings();
    renderChrome(); renderDrawer();
  }

  // ---------- ayarlar ----------
  function renderSettings() {
    const box = $('setView'), p = prefs();
    const tg = (key, title, desc) => `<button class="toggle-row" type="button" role="switch" data-pref="${key}" aria-checked="${!!p[key]}"><b>${title}${desc ? `<small>${desc}</small>` : ''}</b><span class="sw"></span></button>`;
    const cfg = company && company.cfg;
    box.innerHTML = `
      <section class="set-sec"><h2>ADIN</h2>
        <div class="ed-pair"><input class="ed-in" id="setName" autocomplete="name" placeholder="Adın"><button class="btn" id="setNameOk" style="flex:0 0 auto">Kaydet</button></div>
        <p>Kartlarda ve ikonlarda kimin yazdığı bu adla görünür. Ad Google hesabına bağlıdır; burada değiştirince bilgisayarda da değişir.</p></section>
      <section class="set-sec"><h2>EKİP</h2>
        <div class="set-info"><b>${esc(statusText())}</b><small>${cfg ? esc(String(cfg.databaseURL || '').replace(/^https?:\/\//, '')) : ''}</small></div>
        <button class="btn danger" id="leave">Ekipten çık</button>
        <p>Ekip notları ve ikonlar bilgisayardaki NomadApp’le aynı yerden gelir.</p></section>
      <section class="set-sec"><h2>GOOGLE HESABI</h2>
        <div class="set-info"><b>${gAcct ? esc(gAcct.email) : 'Bağlı değil'}</b><small>${gAcct ? esc(pSyncText() || 'Bağlanıyor…') : 'NomadApp’e Google hesabınla girilir'}</small></div>
        <button class="btn${gAcct ? ' danger' : ' primary'}" id="gBtn">${gAcct ? 'Çıkış yap' : 'Google ile giriş yap'}</button></section>
      <section class="set-sec"><h2>BİLDİRİMLER</h2>
        ${tg('team', 'Ekip bildirimleri', '@bahsetmeler ve sana gönderilen notlar')}
        ${tg('icons', 'İkon bildirimleri', 'Adımlar, revize, yazışma ve yeni dosyalar')}
        <p>Bildirimler uygulama açıkken ya da arka planda çalışırken gelir; uygulama tamamen kapatılınca gelmez.</p></section>
      <section class="set-sec"><h2>GÖRÜNÜM</h2>${tg('light', 'Açık tema', '')}</section>
      <section class="set-sec"><h2>SÜRÜM</h2>
        <div class="set-info"><b>NomadApp ${esc(NOMAD.version)}</b><small>Android</small></div>
        <button class="btn" id="updChk">Güncellemeleri denetle</button></section>`;
    const nm = $('setName'); nm.value = myName();
    $('setNameOk').onclick = () => { const v = nm.value.trim(); if (!v) { toast('Adını yaz'); return; } company.setName(v); setProfileName(v); toast('Adın kaydedildi; bilgisayarda da değişir'); renderDrawer(); };
    $('leave').onclick = () => confirmBox('Bu telefon ekipten çıkar; yeniden bağlanmak için ekip kodu gerekir. Ekipteki notlar ve ikonlar silinmez.', leaveTeam, { title: 'Ekipten çık', ok: 'Çık' });
    $('updChk').onclick = () => checkUpdate(true);
    $('gBtn').onclick = () => gAcct ? confirmBox('Google hesabından çıkılsın mı? Notların ve ikonların Drive’ında kalır; tekrar giriş yapınca geri gelir.', () => { googleDisconnect(); }, { title: 'Çıkış yap', ok: 'Çıkış yap' }) : googleConnect().then(() => { if (view === 'settings') renderSettings(); });
    box.querySelectorAll('[data-pref]').forEach(b => b.onclick = () => {
      const k = b.dataset.pref, v = !prefs()[k]; setPref(k, v); b.setAttribute('aria-checked', String(v));
      if (k === 'light') applyTheme();
      if ((k === 'team' || k === 'icons') && v) askNotify();
    });
  }
  function leaveTeam() {
    if (ed) { ed.isNew = false; closeEditor(); }
    company.signOut(); company.configure(null);
    LS.del(K.cfg); LS.del(K.iconAt); idb.del('cache');
    ui = { tabs: [], trash: [], templates: [], roster: [] }; locks = {};
    showJoin();
  }

  // ---------- giriş: önce Google hesabı, sonra (bir kez) ekip kodu ----------
  function showLogin() {
    const j = $('join');
    j.dataset.step = 'google';
    j.innerHTML = `<div class="join-in">
      <img class="join-logo" src="logo.png" alt="">
      <h1>NomadApp</h1>
      <p>Google hesabınla giriş yap. Bilgisayarda da aynı hesapla girdiysen aynı kişi olursun; kişisel notların ve İkonlarım da gelir.</p>
      <div class="join-err" id="jErr"></div>
      <button class="btn primary" id="jGoogle" type="button">${gBusy ? 'Google penceresi açık…' : 'Google ile giriş yap'}</button>
      <small class="join-hint">NomadApp Drive’ında yalnızca kendi oluşturduğu dosyaları görebilir.</small>
      <small class="join-ver">Sürüm ${esc(NOMAD.version)} · <button type="button" id="jUpd">Güncellemeyi denetle</button></small></div>`;
    if (!GPlug) $('jErr').textContent = 'Bu telefonda Google girişi kullanılamıyor.';
    $('jGoogle').onclick = () => googleConnect();
    $('jUpd').onclick = () => checkUpdate(true);
    j.hidden = false;
  }
  function showJoin() {
    if (!gAcct) { showLogin(); return; }
    const j = $('join');
    const keep = j.dataset.step === 'code' && $('jCode') ? $('jCode').value : '';
    j.dataset.step = 'code';
    const nm = profileKnown ? profileName : '';
    j.innerHTML = `<div class="join-in">
      <img class="join-logo" src="logo.png" alt="">
      <h1>Ekibe katıl</h1>
      <p>Ekip notları ve ikonlar, bilgisayardaki NomadApp’le aynı yerden.</p>
      <ol><li>Bilgisayarda NomadApp’i aç: <b>Ayarlar › Ekip › Yalnızca kodu kopyala</b>.</li>
        <li>Kodu telefona gönder (ör. kendine WhatsApp’tan) ve aşağıya yapıştır.</li></ol>
      <textarea id="jCode" placeholder="SN2: ile başlayan ekip kodu" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off"></textarea>
      <small class="join-hint" id="jWhoAmI">${nm ? `Ekipte <b>${esc(nm)}</b> olarak görüneceksin (${esc(gAcct.email)}).` : 'Adın Google hesabından alınıyor…'}</small>
      <div class="join-err" id="jErr"></div>
      <button class="btn primary" id="jGo" type="button">Bağlan</button></div>`;
    $('jCode').value = keep;
    const err = m => { $('jErr').textContent = m || ''; };
    $('jGo').onclick = async () => {
      const code = $('jCode').value.trim(), name = (profileKnown && profileName) || myName() || emailName();
      const c = C.parseConnection(code);
      if (!c || !c.team) { err('Bu bir ekip kodu değil. Bilgisayardaki NomadApp’te Ayarlar › Ekip › “Yalnızca kodu kopyala” ile aldığın, SN2: ile başlayan kodu yapıştır.'); return; }
      err(''); const b = $('jGo'); b.disabled = true; b.textContent = 'Bağlanıyor…';
      try {
        const cfg = { databaseURL: c.databaseURL, team: c.team };
        company.configure(cfg);
        await company.join(name);
        LS.set(K.cfg, cfg);
        if (!profileKnown) setProfileName(name);
        j.hidden = true;
        go('team');
        askNotify();
      } catch (e) {
        err((e && e.message) || 'Bağlanılamadı'); company.configure(null);
        b.disabled = false; b.textContent = 'Bağlan';
      }
    };
    j.hidden = false;
  }

  function updateWhoAmI() {
    const w = $('jWhoAmI'), nm = profileKnown ? profileName : '';
    if (w && gAcct) w.innerHTML = nm ? `Ekipte <b>${esc(nm)}</b> olarak görüneceksin (${esc(gAcct.email)}).` : 'Adın Google hesabından alınıyor…';
  }

  // ---------- geri tuşu, uygulamaya dönüş ----------
  function back() {
    if (!$('viewer').hidden) { closeViewer(); return true; }
    if (!$('modalBg').hidden) { $('modalBg').hidden = true; return true; }
    if (menuOpen) { hideMenus(); return true; }
    if (!$('editor').hidden) { closeEditor(); return true; }
    if (body.classList.contains('drawer-open')) { closeDrawer(); return true; }
    if (view === 'icons' && iconView && iconView.escape()) { renderChrome(); return true; }
    if (view === 'picons' && piconView && piconView.escape()) { renderChrome(); return true; }
    if (view !== 'team' && company && company.auth) { go('team'); return true; }
    return false;
  }
  listen(AppP, 'backButton', () => { if (!back()) Promise.resolve(AppP.minimizeApp && AppP.minimizeApp()).catch(() => {}); });
  listen(AppP, 'appStateChange', s => { if (s && s.isActive) resumed(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && back()) e.preventDefault(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') resumed(); });
  function resumed() {
    if (company && company.auth && st.status !== 'online' && company.retryNow) company.retryNow();
    if (pbackend) pbackend.sync();
    if (Date.now() - updChecked > 6 * 3600e3) checkUpdate(false);
  }
  listen(Notif, 'localNotificationActionPerformed', a => openTarget(a && a.notification && a.notification.extra));

  // ---------- açılış ----------
  async function boot() {
    applyTheme();
    const cache = await idb.get('cache');
    company = new C.CompanySync({
      store: {
        loadAuth: () => LS.get(K.auth, null), saveAuth: a => LS.set(K.auth, a), clearAuth: () => LS.del(K.auth),
        loadCache: () => cache || null, saveCache: c => { idb.set('cache', c); }
      }
    });
    company.on('status', s => {
      const was = st.status; st = s || st;
      if (st.status === 'online' && was !== 'online') { retryUploads(); retryImages(); purgeFiles(); }
      renderChrome(); renderDrawer();
      if (view === 'team') renderTeam();
      if (view === 'settings' && !document.activeElement.closest('#setView')) renderSettings();
    });
    company.on('data', d => {
      ui = d || ui;
      if (view === 'team') renderTeam();
      if (ed) refreshEditor();
      renderDrawer(); renderChrome();
    });
    company.on('locks', l => { locks = l || {}; if (view === 'team') renderTeam(); if (ed) refreshEditor(); });
    company.on('icons', (list, trash) => { iconCbs.forEach(cb => cb(list, trash)); iconActivity(list); renderDrawer(); });
    company.on('inbox', onInbox);
    company.on('error', msg => { if (msg) toast(String(msg)); });
    ensureIcons();
    const cfg = LS.get(K.cfg, null);
    if (cfg && cfg.team) company.configure(cfg);
    if (company.auth) { ui = company.uiState(); go(['team', 'notes', 'icons', 'picons', 'settings'].includes(view) ? view : 'team'); }
    if (gAcct) startPersonal();
    if (!gAcct) showLogin();                    // giriş Google hesabıyla
    else if (!company.auth) showJoin();         // ekip kodu bir kez
    setTimeout(() => checkUpdate(false), 4000);
    window.__nomad = { company: () => company, psync: () => psync, piconApi, backend: () => pbackend, go, state: () => ({ view, teamSel, ed: ed && ed.id, status: st.status, google: gAcct, pready: piconReady() }) };   // test için
  }
  boot();
})();
