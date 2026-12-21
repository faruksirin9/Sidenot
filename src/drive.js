// Kişisel veriler kullanıcının kendi Google Drive'ında (bilgisayarda ve telefonda aynı dosya).
//
// DriveClient: Drive REST API (yalnızca NomadApp'in oluşturduğu dosyalar ve uygulamaya ayrılmış gizli alan).
// DriveBackend: ekip eşitlemesindeki CompanySync'in konuştuğu Firebase REST'ini taklit eder (fetchImpl olarak verilir).
//   Böylece İkonlarım, ekip İkonlar'ının bütün mantığını (adımlar, dosya sürümleri, çöp kutusu…) aynen kullanır.
//   - Liste (ikonlar, notlar…) yerelde tutulur; değişince Drive'daki gizli alana (appDataFolder) yazılır, başka
//     cihazların değişiklikleri düzenli aralıklarla okunup birleştirilir.
//   - Dosyalar ve resimler Drive'da görünen "NomadApp/İkonlar" klasörüne gerçek dosya olarak yüklenir.
//   - Drive'a ulaşılamasa da liste çalışır; bağlanınca eşitlenir.
'use strict';
const HAS_NODE = typeof require === 'function' && typeof module !== 'undefined';
const HAS_BUFFER = typeof Buffer !== 'undefined';

function b64FromBytes(u8) {
  if (HAS_BUFFER) return Buffer.from(u8.buffer ? u8.buffer : u8, u8.byteOffset || 0, u8.byteLength).toString('base64');
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
function bytesFromB64(str) {
  if (HAS_BUFFER) { const b = Buffer.from(String(str || ''), 'base64'); return new Uint8Array(b.buffer, b.byteOffset, b.byteLength); }
  const s = atob(String(str || '')), u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return u8;
}
const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const same = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', psd: 'image/vnd.adobe.photoshop', pdf: 'application/pdf', zip: 'application/zip' };
const mimeOf = name => MIME[String(name || '').split('.').pop().toLowerCase()] || 'application/octet-stream';
const FOLDER = 'application/vnd.google-apps.folder';
const FILE_WAIT = 15 * 60e3;
// yanıt vermeyen bağlantı (uyku, ağ değişimi) eşitlemeyi sonsuza kadar bekletmesin
const waitMax = ms => (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? { signal: AbortSignal.timeout(ms) } : {});
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- Drive REST ----------
class DriveClient {
  // getToken(): geçerli erişim jetonu · invalidate(): 401 gelince jetonu yeniletir
  constructor({ getToken, invalidate, fetchImpl, root = 'https://www.googleapis.com', timeoutMs = 45000 } = {}) {
    this.timeoutMs = timeoutMs;   // liste/kayıt istekleri; dosya indirme ve yükleme için FILE_WAIT
    this.getToken = getToken;
    this.invalidate = invalidate || (() => {});
    this.fetch = fetchImpl || ((...a) => fetch(...a));
    this.root = root.replace(/\/+$/, '');
  }
  async call(method, url, { headers = {}, body, raw, wait } = {}) {
    for (let attempt = 0; ; attempt++) {
      const tok = await this.getToken();
      const res = await this.fetch(url, { method, headers: { Authorization: 'Bearer ' + tok, ...headers }, body, ...waitMax(wait || this.timeoutMs) });
      if (res.status === 401 && attempt === 0) { this.invalidate(); continue; }
      if ((res.status === 429 || res.status >= 500) && attempt < 2) { await sleep(800 * (attempt + 1)); continue; }
      if (!res.ok) {
        let t = ''; try { t = await res.text(); } catch {}
        throw Object.assign(new Error('Drive ' + res.status + (t ? ': ' + t.slice(0, 160) : '')), { status: res.status });
      }
      if (raw) return res;
      if (res.status === 204) return null;
      const txt = await res.text();
      return txt ? JSON.parse(txt) : null;
    }
  }
  qs(o) { return new URLSearchParams(o).toString(); }
  list(q, spaces = 'drive') {
    return this.call('GET', `${this.root}/drive/v3/files?` + this.qs({ q, spaces, pageSize: '100', fields: 'files(id,name,version,modifiedTime,mimeType)' })).then(r => (r && r.files) || []);
  }
  createMeta(meta) {
    return this.call('POST', `${this.root}/drive/v3/files?fields=id,version,name`, { headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify(meta) });
  }
  uploadMedia(id, bytes, type) {
    return this.call('PATCH', `${this.root}/upload/drive/v3/files/${encodeURIComponent(id)}?uploadType=media&fields=id,version,modifiedTime`, { headers: { 'Content-Type': type || 'application/octet-stream' }, body: bytes });
  }
  meta(id) { return this.call('GET', `${this.root}/drive/v3/files/${encodeURIComponent(id)}?fields=id,version,modifiedTime,trashed`); }
  async download(id) {
    const res = await this.call('GET', `${this.root}/drive/v3/files/${encodeURIComponent(id)}?alt=media`, { raw: true, wait: FILE_WAIT });
    return new Uint8Array(await res.arrayBuffer());
  }
  rename(id, name) {
    return this.call('PATCH', `${this.root}/drive/v3/files/${encodeURIComponent(id)}?fields=id,name`, { headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify({ name }) });
  }
  trash(id) {
    return this.call('PATCH', `${this.root}/drive/v3/files/${encodeURIComponent(id)}?fields=id`, { headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify({ trashed: true }) });
  }
  // her boyutta dosya: önce yükleme oturumu açılır, sonra baytlar tek seferde gönderilir
  async uploadNew(meta, bytes, type) {
    type = type || 'application/octet-stream';
    const res = await this.call('POST', `${this.root}/upload/drive/v3/files?uploadType=resumable&fields=id,version,name`, {
      headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': type, 'X-Upload-Content-Length': String(bytes.length) },
      body: JSON.stringify(meta), raw: true
    });
    const loc = res.headers.get('location');
    if (!loc) throw new Error('Drive: yükleme adresi gelmedi');
    const tok = await this.getToken();
    const put = await this.fetch(loc, { method: 'PUT', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': type }, body: bytes, ...waitMax(FILE_WAIT) });
    if (!put.ok) throw Object.assign(new Error('Drive yükleme ' + put.status), { status: put.status });
    return put.json();
  }
  async folder(name, parent) {
    const q = `name = '${String(name).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}' and mimeType = '${FOLDER}' and trashed = false` + (parent ? ` and '${parent}' in parents` : ` and 'root' in parents`);
    const found = await this.list(q);
    if (found.length) return found[0].id;
    const r = await this.createMeta({ name, mimeType: FOLDER, ...(parent ? { parents: [parent] } : {}) });
    return r.id;
  }
}

// ---------- Firebase REST taklidi ----------
const resp = (status, body, headers = {}) => new Response(body === undefined ? 'null' : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
const resolveSv = v => {
  if (isObj(v)) {
    if (v['.sv'] === 'timestamp') return Date.now();
    const o = {}; for (const [k, x] of Object.entries(v)) o[k] = resolveSv(x); return o;
  }
  return v;
};
const etagOf = v => { const s = JSON.stringify(v === undefined ? null : v); let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return '"' + (h >>> 0).toString(16) + s.length + '"'; };
const splitPath = p => String(p || '').split('/').filter(Boolean);

// Her cihaz yalnızca kendi dosyasını yazar (nomadapp-kisisel-<cihaz>.json); okurken bütün cihazların dosyaları
// birleştirilir. Her yaprak (ör. icons/ic1/desc) en son kim ne zaman yazdıysa o kalır; silmeler de iz bırakır.
// Drive'da koşullu yazma olmadığı için iki cihazın aynı dosyayı ezmesi böylece hiç olmaz.
const PREFIX = 'nomadapp-kisisel-';
const BLOBS = '~blobs';
const TOMB_DAYS = 30;   // silme izleri 30 gün tutulur
function flatten(v, path, out) {
  if (isObj(v)) { for (const k of Object.keys(v)) flatten(v[k], path ? path + '/' + k : k, out); }
  else if (v !== null && v !== undefined) out.push([path, v]);
}
const later = (a, b) => !b || a[0] > b[0] || (a[0] === b[0] && String(a[1]) > String(b[1]));
const randId = () => { let s = ''; for (let i = 0; i < 12; i++) s += 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]; return s; };

class DriveBackend {
  // drive: DriveClient · store: { load(): durum | null, save(durum) } (bu cihazdaki kopya)
  constructor({ drive, store, folders = ['NomadApp', 'İkonlar'], pollMs = 30000, debounceMs = 1500 } = {}) {
    this.drive = drive;
    this.store = store || null;
    this.folders = folders;
    this.pollMs = pollMs;
    this.debounceMs = debounceMs;
    let st = null; try { st = this.store && this.store.load ? this.store.load() : null; } catch {}
    st = isObj(st) ? st : {};
    this.dev = typeof st.dev === 'string' && st.dev ? st.dev : randId();
    this.entries = isObj(st.entries) ? st.entries : {};   // yaprak yolu → [zaman, cihaz, değer | null]
    this.lastT = Number(st.lastT) || 0;
    this.myFileId = st.myFileId || null;
    this.known = isObj(st.known) ? st.known : {};          // öbür cihaz dosyası → okunan sürüm
    this.dirty = !!st.dirty;
    this.folderIds = isObj(st.folderIds) ? st.folderIds : {};
    this.tree = {};
    this.rebuild();
    this.subs = new Set();
    this.listeners = {};
    this.state = { status: 'idle', lastSync: Number(st.lastSync) || 0, error: '' };
    this.syncT = null; this.saveT = null; this.pollT = null; this.syncing = null; this.again = false; this.stopped = true;
    this.fetch = this.fetch.bind(this);
  }
  on(ev, f) { (this.listeners[ev] = this.listeners[ev] || []).push(f); return this; }
  emit(ev, ...a) { for (const f of this.listeners[ev] || []) { try { f(...a); } catch {} } }
  status() { return { ...this.state, dirty: this.dirty }; }
  setState(o) { this.state = { ...this.state, ...o }; this.emit('status', this.status()); }
  myName() { return PREFIX + this.dev + '.json'; }

  start() {
    this.stopped = false;
    clearInterval(this.pollT);
    this.pollT = setInterval(() => this.sync(), this.pollMs);
    return this.sync();
  }
  stop() {
    this.stopped = true;
    clearInterval(this.pollT); clearTimeout(this.syncT); this.pollT = this.syncT = null;
    this.persistNow();
    for (const s of [...this.subs]) s.close();
  }
  persistSoon() { clearTimeout(this.saveT); this.saveT = setTimeout(() => this.persistNow(), 300); }
  persistNow() {
    clearTimeout(this.saveT); this.saveT = null;
    try { this.store && this.store.save && this.store.save({ dev: this.dev, entries: this.entries, lastT: this.lastT, myFileId: this.myFileId, known: this.known, dirty: this.dirty, folderIds: this.folderIds, lastSync: this.state.lastSync }); } catch {}
  }
  changed() {
    this.dirty = true;
    this.persistSoon();
    if (!this.stopped) { clearTimeout(this.syncT); this.syncT = setTimeout(() => this.sync(), this.debounceMs); }
  }

  // ---- ağaç ----
  get(path) {
    let o = this.tree;
    for (const p of splitPath(path)) { if (!isObj(o)) return null; o = o[p]; }
    return o === undefined ? null : clone(o);
  }
  setTree(path, value) {
    const parts = splitPath(path);
    if (!parts.length) { this.tree = isObj(value) ? clone(value) : {}; return; }
    const chain = [this.tree];
    let o = this.tree;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!isObj(o[parts[i]])) { if (value === null || value === undefined) return; o[parts[i]] = {}; }
      o = o[parts[i]]; chain.push(o);
    }
    const k = parts[parts.length - 1];
    if (value === null || value === undefined || (isObj(value) && !Object.keys(value).length)) delete o[k];
    else o[k] = clone(value);
    for (let i = chain.length - 1; i > 0; i--) if (!Object.keys(chain[i]).length) delete chain[i - 1][parts[i - 1]]; else break;   // boş kalan dallar silinir
  }
  tick() { const t = Math.max(Date.now(), this.lastT + 1); this.lastT = t; return t; }
  // yerel yazma: yolun altındaki eski yapraklar silinir (iz bırakır), yeni değerin yaprakları yazılır
  write(path, value) {
    path = splitPath(path).join('/');
    const t = this.tick(), pre = path + '/';
    for (const [k, e] of Object.entries(this.entries)) if (e[2] !== null && (k === path || k.startsWith(pre) || !path)) this.entries[k] = [t, this.dev, null];
    const parts = splitPath(path);
    for (let i = 1; i < parts.length; i++) { const a = parts.slice(0, i).join('/'); const e = this.entries[a]; if (e && e[2] !== null) this.entries[a] = [t, this.dev, null]; }
    const leaves = []; flatten(clone(value), path, leaves);
    for (const [p, x] of leaves) this.entries[p] = [t, this.dev, x];
    this.setTree(path, value);
  }
  // bütün yapraklar zaman sırasıyla uygulanır: hem değer hem yapı çakışmasında sonraki yazma kazanır
  rebuild() {
    const list = Object.entries(this.entries).sort((a, b) => a[1][0] - b[1][0] || (String(a[1][1]) < String(b[1][1]) ? -1 : String(a[1][1]) > String(b[1][1]) ? 1 : 0));
    this.tree = {};
    for (const [p, e] of list) this.setTree(p, e[2]);
  }
  mergeEntries(e) {
    let changed = false;
    for (const [p, x] of Object.entries(e)) {
      if (!Array.isArray(x) || x.length < 3 || typeof x[0] !== 'number') continue;
      if (later(x, this.entries[p])) { this.entries[p] = x; changed = true; if (x[0] > this.lastT) this.lastT = x[0]; }
    }
    return changed;
  }
  gc() {
    const cut = Date.now() - TOMB_DAYS * 864e5;
    for (const [k, e] of Object.entries(this.entries)) if (e[2] === null && e[0] < cut) delete this.entries[k];
  }
  // canlı akış: yazılan yer bir dinleyicinin içindeyse ona haber ver
  notify(abs, type, data) {
    for (const s of this.subs) {
      const sp = s.path ? s.path + '/' : '';
      if (abs === s.path) s.send(type, { path: '/', data });
      else if (!s.path || abs.startsWith(sp)) s.send(type, { path: '/' + abs.slice(sp.length), data });
      else if (!abs || (s.path + '/').startsWith(abs + '/')) s.send('put', { path: '/', data: this.get(s.path) });
    }
  }
  refreshAll() { for (const s of this.subs) s.send('put', { path: '/', data: this.get(s.path) }); }
  openStream(path, signal) {
    let ctrl = null;
    const enc = new TextEncoder();
    const sub = {
      path,
      send: (ev, data) => { try { ctrl.enqueue(enc.encode(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`)); } catch {} },
      close: () => { this.subs.delete(sub); try { ctrl.close(); } catch {} }
    };
    const body = new ReadableStream({ start: c => { ctrl = c; }, cancel: () => { this.subs.delete(sub); } });
    this.subs.add(sub);
    if (signal) { if (signal.aborted) sub.close(); else signal.addEventListener('abort', () => sub.close(), { once: true }); }
    sub.send('put', { path: '/', data: this.get(path) });
    return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  }

  async fetch(url, opts = {}) {
    const u = new URL(url);
    const m = u.pathname.match(/^\/(.*)\.json$/);
    if (!m) return resp(404, { error: 'not found' });
    const path = splitPath(decodeURIComponent(m[1])).join('/');
    const method = String(opts.method || 'GET').toUpperCase();
    const h = {}; for (const [k, v] of Object.entries(opts.headers || {})) h[k.toLowerCase()] = v;
    if (path === BLOBS || path.startsWith(BLOBS + '/')) return resp(401, { error: 'Permission denied' });
    const bm = path.match(/^teams\/[^/]+_(files|img)\/([^/]+)$/);
    if (bm) return this.blob(method, bm[1], bm[2], opts.body);
    if (/^teams\/[^/]+_(hist|files|img)(\/|$)/.test(path)) return resp(200, null);   // not geçmişi tutulmaz
    if (method === 'GET' && String(h.accept || '').includes('text/event-stream')) return this.openStream(path, opts.signal);
    if (method === 'GET') { const v = this.get(path); return resp(200, v, h['x-firebase-etag'] ? { ETag: etagOf(v) } : {}); }
    const isPresence = p => /^teams\/[^/]+\/presence(\/|$)/.test(p);   // tek kişi: kim çevrimiçi tutulmaz
    if (isPresence(path)) return resp(200, null);
    let body = null;
    try { body = opts.body ? JSON.parse(typeof opts.body === 'string' ? opts.body : new TextDecoder().decode(opts.body)) : null; } catch { return resp(400, { error: 'Invalid data' }); }
    if (method === 'PUT' || method === 'DELETE') {
      if (h['if-match'] && h['if-match'] !== etagOf(this.get(path))) return resp(412, this.get(path), { ETag: etagOf(this.get(path)) });
      const v = method === 'DELETE' ? null : resolveSv(body);
      this.write(path, v);
      this.notify(path, 'put', this.get(path));
      this.changed();
      return resp(200, v);
    }
    if (method === 'PATCH') {
      if (!isObj(body)) return resp(400, { error: 'Invalid data' });
      const out = {};
      for (const [k, v] of Object.entries(body)) {
        const p = splitPath(path + '/' + k).join('/');
        if (isPresence(p) || p.startsWith(BLOBS)) continue;
        const val = resolveSv(v);
        this.write(p, val);
        out[k] = val;
      }
      if (Object.keys(out).length) {
        for (const s of this.subs) {
          if (s.path === path) s.send('patch', { path: '/', data: out });
          else if (!s.path || path.startsWith(s.path + '/')) s.send('patch', { path: '/' + path.slice(s.path ? s.path.length + 1 : 0), data: out });
          else if (!path || s.path.startsWith(path + '/')) s.send('put', { path: '/', data: this.get(s.path) });
        }
        this.changed();
      }
      return resp(200, out);
    }
    return resp(405, { error: 'method' });
  }

  // ---- dosyalar ve resimler: Drive'da gerçek dosya ----
  async folderId(kind) {
    const names = kind === 'img' ? [...this.folders, 'Görseller'] : this.folders;
    const key = names.join('/');
    if (this.folderIds[key]) return this.folderIds[key];
    let parent = null;
    for (let i = 0; i < names.length; i++) {
      const k = names.slice(0, i + 1).join('/');
      parent = this.folderIds[k] || await this.drive.folder(names[i], parent);
      this.folderIds[k] = parent;
    }
    this.persistSoon();
    return parent;
  }
  blobOf(key) { const v = this.get(BLOBS + '/' + key); return isObj(v) && v.id ? v : null; }
  // final dosya yeniden adlandırılınca Drive'daki gerçek dosyanın adı da değişsin
  async renameFile(fid, name) {
    const b = this.blobOf('f_' + fid);
    if (!b || !name || b.name === name) return false;
    try { await this.drive.rename(b.id, name); } catch { return false; }
    const cur = this.blobOf('f_' + fid);
    if (cur) this.setBlob('f_' + fid, { ...cur, name });
    return true;
  }
  setBlob(key, v) { this.write(BLOBS + '/' + key, v); this.changed(); }
  async blob(method, kind, key, bodyStr) {
    const realName = kind === 'img' ? key.replace(/,/g, '.') : key;
    const bk = (kind === 'files' ? 'f_' : 'i_') + key;
    if (method === 'PUT') {
      let o = null; try { o = JSON.parse(bodyStr); } catch {}
      if (!o || typeof o.d !== 'string') return resp(400, { error: 'Invalid data' });
      if (kind === 'img' && this.blobOf(bk)) return resp(200, {});   // aynı içerik (ad içeriğin özetidir)
      try {
        const bytes = bytesFromB64(o.d);
        const name = kind === 'files' ? String(o.name || realName).slice(0, 120) : realName;
        const type = o.type || mimeOf(name);
        const r = await this.drive.uploadNew({ name, parents: [await this.folderId(kind)] }, bytes, type);
        this.setBlob(bk, { id: r.id, name, type, size: bytes.length });
        return resp(200, {});
      } catch (e) { return resp(503, { error: 'Drive’a yüklenemedi' }); }
    }
    if (method === 'GET') {
      const b = this.blobOf(bk);
      if (!b) return resp(200, null);
      try {
        const bytes = await this.drive.download(b.id);
        return resp(200, { d: b64FromBytes(bytes), type: b.type || '', name: b.name || '' });
      } catch (e) { return e.status === 404 ? resp(200, null) : resp(503, { error: 'Drive’dan indirilemedi' }); }
    }
    if (method === 'DELETE') {
      const b = this.blobOf(bk);
      if (b) {
        try { await this.drive.trash(b.id); } catch (e) { if (e.status !== 404) return resp(503, { error: 'Drive’da silinemedi' }); }
        this.setBlob(bk, null);
      }
      return resp(200, null);
    }
    return resp(405, { error: 'method' });
  }

  // ---- Drive ile eşitleme ----
  sync() {
    if (this.stopped) return Promise.resolve(false);
    if (this.syncing) { this.again = true; return this.syncing; }
    this.syncing = (async () => {
      let ok = false;
      try { this.setState({ status: 'syncing' }); await this.syncOnce(); ok = true; this.setState({ status: 'idle', error: '', noScope: false, lastSync: Date.now() }); }
      catch (e) {
        const msg = String((e && e.message) || e);
        this.setState({ status: 'offline', error: msg, noScope: !!(e && e.status === 403 && /insufficient|scope/i.test(msg)) });   // Drive izni verilmemiş
      }
      finally { this.syncing = null; this.persistNow(); }
      if (this.again && !this.stopped) { this.again = false; return this.sync(); }
      return ok;
    })();
    return this.syncing;
  }
  async syncOnce() {
    const files = await this.drive.list('trashed = false', 'appDataFolder');
    let changed = false;
    const seen = new Set();
    for (const f of files) {
      if (!f.name || !f.name.startsWith(PREFIX)) continue;
      if (f.name === this.myName()) { this.myFileId = this.myFileId || f.id; continue; }
      seen.add(f.id);
      if (this.known[f.id] === String(f.version)) continue;
      let doc = null;
      try { doc = JSON.parse(new TextDecoder().decode(await this.drive.download(f.id))); } catch (e) { if (e && e.status) throw e; }
      if (doc && isObj(doc.e)) changed = this.mergeEntries(doc.e) || changed;
      this.known[f.id] = String(f.version);
    }
    for (const id of Object.keys(this.known)) if (!seen.has(id)) delete this.known[id];
    if (changed) { this.rebuild(); this.refreshAll(); this.persistSoon(); }
    if (this.dirty || !this.myFileId) {
      this.gc();
      const mark = this.lastT;
      const body = new TextEncoder().encode(JSON.stringify({ v: 2, dev: this.dev, at: Date.now(), e: this.entries }));
      if (!this.myFileId) { const r = await this.drive.createMeta({ name: this.myName(), parents: ['appDataFolder'], mimeType: 'application/json' }); this.myFileId = r.id; }
      try { await this.drive.uploadMedia(this.myFileId, body, 'application/json'); }
      catch (e) { if (e.status === 404) this.myFileId = null; throw e; }
      this.dirty = this.lastT !== mark;   // yükleme sürerken yeni değişiklik geldiyse bir sonraki turda
      if (this.dirty) this.changed();
    }
  }
}

const API = { DriveClient, DriveBackend, b64FromBytes, bytesFromB64, mimeOf };
if (HAS_NODE) module.exports = API; else globalThis.NomadDrive = API;
