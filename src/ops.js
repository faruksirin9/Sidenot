// Not işlemleri — hem uygulama (main.js) hem MCP sunucusu (mcp/server.js) kullanır.
// Hepsi veri nesnesi üzerinde çalışan saf fonksiyonlar: { tabs: [{ id, name, color, notes: [...] }], active }
// Değiştiren işlemler aynı argümanlarla ikinci kez uygulanırsa aynı sonucu üretir
// (id ve zaman argümanlardan gelir) — uygulamanın çakışma onarımı buna dayanıyor.
'use strict';

// 16 yumuşak renk (arayüzdeki paletle aynı sıra)
const COLORS = ['#D69AA0', '#D9BA7A', '#93C29B', '#86AED6', '#AE9FD6', '#D29E7E', '#7FC4B8', '#9AA6B8',
                '#E3A98C', '#C9B06B', '#B5B77C', '#6FB3A6', '#7EA0C8', '#C98DB4', '#A58AB8', '#B9A992'];
const COLOR_NAMES = {
  pembe: '#D69AA0', sari: '#D9BA7A', 'sarı': '#D9BA7A', yesil: '#93C29B', 'yeşil': '#93C29B', mavi: '#86AED6',
  mor: '#AE9FD6', turuncu: '#D29E7E', gri: '#9AA6B8', turkuaz: '#7FC4B8',
  mercan: '#E3A98C', bal: '#C9B06B', fistik: '#B5B77C', 'fıstık': '#B5B77C', deniz: '#6FB3A6', lavanta: '#7EA0C8',
  orkide: '#C98DB4', erik: '#A58AB8', kraft: '#B9A992', arduvaz: '#9AA6B8',
  pink: '#D69AA0', yellow: '#D9BA7A', green: '#93C29B', blue: '#86AED6', purple: '#AE9FD6', orange: '#D29E7E', gray: '#9AA6B8', teal: '#7FC4B8'
};
const TASK_RE = /^\s*\[([ xX])\]\s?(.*)$/;
const FENCE_RE = /^\s*```/;

const uid = () => Math.random().toString(36).slice(2, 10);
const low = s => String(s || '').toLocaleLowerCase('tr').trim();

function fail(msg) { const e = new Error(msg); e.userError = true; throw e; }

function resolveColor(c, used = []) {
  if (!c) return COLORS.find(x => !used.includes(x)) || COLORS[used.length % COLORS.length];
  const k = low(c);
  if (COLOR_NAMES[k]) return COLOR_NAMES[k];
  if (/^#[0-9a-f]{6}$/i.test(c)) return c;
  fail(`Renk anlaşılmadı: "${c}". Şunlardan biri olabilir: ${Object.keys(COLOR_NAMES).filter(n => /^[a-zçğıöşü]+$/.test(n)).join(', ')} ya da #rrggbb.`);
}

function findTab(data, ref) {
  if (!ref) return null;
  return data.tabs.find(t => t.id === ref) || data.tabs.find(t => low(t.name) === low(ref)) || null;
}
function needTab(data, ref) {
  const t = findTab(data, ref);
  if (!t) fail(`"${ref}" adında bir sekme yok. Mevcut sekmeler: ${data.tabs.map(x => x.name).join(', ') || '(yok)'}`);
  return t;
}
function findNote(data, id) {
  for (const tab of data.tabs) {
    const note = (tab.notes || []).find(n => n.id === id);
    if (note) return { tab, note };
  }
  return null;
}
function needNote(data, id) {
  const f = findNote(data, id);
  if (!f) fail(`"${id}" kimlikli bir not bulunamadı. Önce list_notes ya da search_notes ile kimliği kontrol et.`);
  return f;
}

function taskStats(text) {
  let total = 0, done = 0, inCode = false;
  String(text || '').split('\n').forEach(l => {
    if (FENCE_RE.test(l)) { inCode = !inCode; return; }
    if (inCode) return;
    const m = l.match(TASK_RE); if (m) { total++; if (m[1] !== ' ') done++; }
  });
  return { total, done };
}

// pano sütunu: tamamlanan not Bitti'de; değilse panoda yerleştirildiği sütun (Yapılıyor) ya da Yapılacak
const COLUMN_NAMES = { todo: 'Yapılacak', doing: 'Yapılıyor', done: 'Bitti' };
const isComplete = note => { const s = taskStats(note.text); return s.total ? s.done === s.total : note.done === true; };
const columnOf = note => (isComplete(note) ? 'done' : note.col === 'doing' ? 'doing' : 'todo');
function columnKey(c) {
  const k = low(c).replace(/\s+/g, '');
  if (['todo', 'yapılacak', 'yapilacak', 'to-do', 'backlog'].includes(k)) return 'todo';
  if (['doing', 'yapılıyor', 'yapiliyor', 'inprogress', 'in-progress', 'progress'].includes(k)) return 'doing';
  if (['done', 'bitti', 'tamamlandı', 'tamamlandi', 'completed', 'complete'].includes(k)) return 'done';
  return null;
}
// #etiket: harfle başlar; kod bloğu, `satır içi kod` ve bağlantı içinde sayılmaz (arayüzle aynı kural)
const TAG_RE = /(^|[\s(\[{,;:!?])#(\p{L}[\p{L}\p{N}_-]{0,29})(?![\p{L}\p{N}_-])/gu;
const tagKey = t => low(String(t || '').replace(/^#/, '')).replace(/ı/g, 'i');   // #UI = #ui, #Işık = #ışık
function tagEntries(text) {
  const out = [], seen = new Set();
  let inCode = false;
  for (const line of String(text || '').split('\n')) {
    if (FENCE_RE.test(line)) { inCode = !inCode; continue; }
    if (inCode) continue;
    const plain = line.replace(/`[^`\n]+`/g, ' ').replace(/https?:\/\/[^\s<>"'`]+/g, ' ');
    TAG_RE.lastIndex = 0;
    let m;
    while ((m = TAG_RE.exec(plain))) {
      const k = tagKey(m[2]);
      if (!seen.has(k)) { seen.add(k); out.push({ key: k, label: m[2] }); }
      TAG_RE.lastIndex = m.index + m[0].length;
    }
  }
  return out;
}
const tagsOf = text => tagEntries(text).map(e => e.key);
function setAllTasks(text, on) {
  let inCode = false;
  return String(text || '').split('\n').map(l => {
    if (FENCE_RE.test(l)) { inCode = !inCode; return l; }
    if (inCode) return l;
    return TASK_RE.test(l) ? l.replace(/\[([ xX])\]/, on ? '[x]' : '[ ]') : l;
  }).join('\n');
}

function summary(note, tab) {
  const st = taskStats(note.text);
  const tags = tagEntries(note.text).map(e => e.label);
  return {
    id: note.id, tab: tab.name, tab_id: tab.id,
    text: note.text, pinned: !!note.pinned,
    column: COLUMN_NAMES[columnOf(note)],
    images: (note.images || []).length,
    tasks: st.total ? `${st.done}/${st.total}` : undefined,
    tags: tags.length ? tags : undefined,
    reminder: Number.isFinite(note.remind) ? new Date(note.remind).toISOString() : undefined,
    urgent: note.urgent === true ? true : undefined,
    who: typeof note.who === 'string' && note.who ? note.who : undefined,
    due: Number.isFinite(note.due) ? new Date(note.due).toISOString() : undefined,
    updated: note.t ? new Date(note.t).toISOString() : undefined
  };
}
const sorted = notes => [...notes].sort((a, b) => (!!b.pinned - !!a.pinned) || ((b.t || 0) - (a.t || 0)));

const ops = {
  list_tabs(data) {
    return data.tabs.map(t => {
      const st = (t.notes || []).reduce((a, n) => { const s = taskStats(n.text); a.total += s.total; a.done += s.done; return a; }, { total: 0, done: 0 });
      return { id: t.id, name: t.name, color: t.color, notes: (t.notes || []).length, tasks: st.total ? `${st.done}/${st.total}` : undefined };
    });
  },

  list_notes(data, { tab, limit, column, tag } = {}) {
    const tabs = tab ? [needTab(data, tab)] : data.tabs;
    const col = column ? columnKey(column) : null;
    if (column && !col) fail(`Sütun anlaşılmadı: "${column}". Yapılacak, Yapılıyor ya da Bitti olabilir.`);
    const tg = tag ? tagKey(tag) : null;
    const out = [];
    tabs.forEach(t => sorted(t.notes || []).forEach(n => {
      if (col && columnOf(n) !== col) return;
      if (tg && !tagsOf(n.text).includes(tg)) return;
      out.push(summary(n, t));
    }));
    return limit ? out.slice(0, Math.max(1, limit | 0)) : out;
  },

  get_note(data, { id }) {
    const { tab, note } = needNote(data, id);
    return summary(note, tab);
  },

  search_notes(data, { query, tab } = {}) {
    const q = low(query);
    if (!q) fail('Arama metni boş olamaz.');
    const tabs = tab ? [needTab(data, tab)] : data.tabs;
    const out = [];
    tabs.forEach(t => {
      if (low(t.name).includes(q)) (t.notes || []).forEach(n => out.push(summary(n, t)));
      else (t.notes || []).forEach(n => { if (low(n.text).includes(q)) out.push(summary(n, t)); });
    });
    return out;
  },

  add_note(data, { tab, text, pinned, create_tab, id, now }) {
    if (typeof text !== 'string' || !text.trim()) fail('Not metni boş olamaz.');
    let t = tab ? findTab(data, tab) : (findTab(data, data.active) || data.tabs[0]);
    if (!t) {
      if (tab && create_tab) {
        t = { id: 'tab-' + (id || uid()), name: String(tab).slice(0, 24), color: resolveColor(null, data.tabs.map(x => x.color)), notes: [] };
        data.tabs.push(t);
      } else if (tab) needTab(data, tab);
      else fail('Hiç sekme yok. create_tab: true ile bir sekme adı ver.');
    }
    const noteId = id || uid();
    let note = t.notes.find(n => n.id === noteId);
    if (!note) {
      note = { id: noteId, text, pinned: !!pinned, t: now || Date.now() };
      t.notes.push(note);
    }
    return summary(note, t);
  },

  update_note(data, { id, text, append, pinned, now }) {
    const { tab, note } = needNote(data, id);
    if (text === undefined && append === undefined && pinned === undefined) fail('Değiştirilecek bir şey verilmedi (text, append ya da pinned).');
    // önce yeni metni hesapla, doğrula; sonra uygula (hata olursa not değişmeden kalsın)
    let next = typeof text === 'string' ? text : note.text;
    if (typeof append === 'string' && append) {
      // aynı ekleme ikinci kez uygulanırsa tekrarlama
      const add = append.replace(/^\n+/, '');
      if (!next.endsWith(add)) next = next.replace(/\s+$/, '') + (next.trim() ? '\n' : '') + add;
    }
    if (!next.trim() && !(note.images || []).length) fail('Not metni boş bırakılamaz; silmek için delete_note kullan.');
    note.text = next;
    if (typeof pinned === 'boolean') note.pinned = pinned;
    note.t = now || Date.now();
    return summary(note, tab);
  },

  set_task(data, { id, item, done, now }) {
    const { tab, note } = needNote(data, id);
    const q = low(item);
    if (!q) fail('Hangi madde olduğunu belirt (item).');
    const lines = note.text.split('\n');
    let inCode = false, hit = -1;
    for (let i = 0; i < lines.length; i++) {
      if (FENCE_RE.test(lines[i])) { inCode = !inCode; continue; }
      if (inCode) continue;
      const m = lines[i].match(TASK_RE);
      if (m && low(m[2]).includes(q)) { hit = i; break; }
    }
    if (hit < 0) fail(`Bu notta "${item}" içeren bir yapılacak maddesi yok.`);
    lines[hit] = lines[hit].replace(/\[([ xX])\]/, done === false ? '[ ]' : '[x]');
    note.text = lines.join('\n');
    note.t = now || Date.now();
    return summary(note, tab);
  },

  // panoda kartı başka sütuna al: Bitti notu tamamlar (maddeler işaretlenir), Bitti'den çıkarmak geri alır
  set_column(data, { id, column, now }) {
    const { tab, note } = needNote(data, id);
    const key = columnKey(column);
    if (!key) fail(`Sütun anlaşılmadı: "${column}". Yapılacak, Yapılıyor ya da Bitti olabilir.`);
    const tasks = taskStats(note.text).total > 0;
    if (key === 'done') {
      if (!isComplete(note)) { if (tasks) note.text = setAllTasks(note.text, true); else note.done = true; }
      note.col = 'done';
    } else {
      if (isComplete(note)) { if (tasks) note.text = setAllTasks(note.text, false); delete note.done; }
      if (key === 'doing') note.col = 'doing'; else delete note.col;
    }
    delete note.ord;          // yeni sütununun en üstünde görünsün
    note.t = now || Date.now();
    return summary(note, tab);
  },

  // hatırlatıcı: zamanı gelince Sidenote Windows bildirimi gösterir (uygulama açık olmalı; kapalıysa açılınca)
  set_reminder(data, { id, at }) {
    const { tab, note } = needNote(data, id);
    if (at === null || at === undefined || at === '' || at === false) { delete note.remind; return summary(note, tab); }
    const t = typeof at === 'number' ? at : Date.parse(String(at));
    if (!Number.isFinite(t)) fail(`Zaman anlaşılmadı: "${at}". ISO biçiminde ver (ör. 2026-12-16T09:00:00+03:00).`);
    if (t < Date.now() - 60e3) fail('Hatırlatıcı geçmiş bir zamana kurulamaz.');
    note.remind = Math.round(t);
    return summary(note, tab);
  },

  move_note(data, { id, tab }) {
    const found = needNote(data, id);
    const target = needTab(data, tab);
    if (found.tab !== target) {
      found.tab.notes = found.tab.notes.filter(n => n !== found.note);
      target.notes.push(found.note);
    }
    return summary(found.note, target);
  },

  delete_note(data, { id }) {
    const f = findNote(data, id);
    if (!f) return { deleted: false, id, reason: 'zaten yok' };
    f.tab.notes = f.tab.notes.filter(n => n !== f.note);
    // çöp kutusuna: 30 gün içinde Sidenote'tan geri getirilebilir
    data.trash = (Array.isArray(data.trash) ? data.trash : []).filter(e => e && e.id !== f.note.id);
    data.trash.unshift({ ...f.note, tab: f.tab.id, tabName: f.tab.name, at: Date.now() });
    return { deleted: true, id, tab: f.tab.name, text: f.note.text, trash: 'Çöp kutusuna taşındı (30 gün geri getirilebilir)' };
  },

  add_tab(data, { name, color, id }) {
    const n = String(name || '').trim();
    if (!n) fail('Sekme adı boş olamaz.');
    const existing = findTab(data, n);
    if (existing) return { id: existing.id, name: existing.name, color: existing.color, existed: true };
    const t = { id: id || uid(), name: n.slice(0, 24), color: resolveColor(color, data.tabs.map(x => x.color)), notes: [] };
    data.tabs.push(t);
    return { id: t.id, name: t.name, color: t.color, existed: false };
  },

  update_tab(data, { tab, name, color }) {
    const t = needTab(data, tab);
    if (name !== undefined) { const n = String(name).trim(); if (!n) fail('Sekme adı boş olamaz.'); t.name = n.slice(0, 24); }
    if (color !== undefined) t.color = resolveColor(color);
    return { id: t.id, name: t.name, color: t.color };
  }
};

const MUTATING = new Set(['add_note', 'update_note', 'set_task', 'set_column', 'set_reminder', 'move_note', 'delete_note', 'add_tab', 'update_tab']);

// Değiştiren işlemlerin argümanlarını belirleyici hale getir (id + zaman bir kez üretilir)
function prepare(name, args) {
  const a = { ...(args || {}) };
  if (name === 'add_note' || name === 'add_tab') a.id = a.id || uid();
  if (MUTATING.has(name)) a.now = a.now || Date.now();
  return a;
}

function run(data, name, args) {
  const fn = ops[name];
  if (!fn) fail(`Bilinmeyen işlem: ${name}`);
  if (!data || !Array.isArray(data.tabs)) fail('Not verisi okunamadı.');
  return fn(data, args || {});
}

module.exports = { ops, run, prepare, MUTATING, findNote, taskStats, tagsOf, columnOf, COLORS };
