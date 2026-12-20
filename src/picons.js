// İkonlarım (kişisel ikon takibi): ekip İkonlar'ının aynısı, ama veriler kullanıcının kendi Google Drive'ında.
// Liste Drive'ın uygulamaya ayrılmış gizli alanında, dosyalar ve resimler Drive'daki "NomadApp/İkonlar" klasöründe.
// Ana süreçte çalışır: Google bağlantısı, Drive eşitlemesi ve arayüzün (picons:* / google:*) kanalları.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { GoogleAuth } = require('./google');
const { DriveClient, DriveBackend } = require('./drive');
const { CompanySync } = require('./company');

// Google uygulama kimliği: sürüm derlenirken GitHub Secrets'tan google-oauth.json'a yazılır (depoda durmaz).
// Geliştirirken ortam değişkenleriyle de verilebilir.
function googleConfig(dir) {
  if (process.env.NOMAD_GOOGLE_CLIENT_ID) return { clientId: process.env.NOMAD_GOOGLE_CLIENT_ID, clientSecret: process.env.NOMAD_GOOGLE_CLIENT_SECRET || '' };
  try {
    const j = JSON.parse(fs.readFileSync(path.join(dir, 'google-oauth.json'), 'utf8'));
    return j && j.clientId ? { clientId: String(j.clientId), clientSecret: String(j.clientSecret || '') } : null;
  } catch { return null; }
}

function setupPersonalIcons(d) {
  const { ipcMain, dialog, shell, BrowserWindow, userDir, toDock, readJSON, writeJSONAtomic, safeStorage, makeThumb, prepImage, safeFile, newId, myName } = d;
  const ep = process.env.NOMAD_GOOGLE_ENDPOINTS ? JSON.parse(process.env.NOMAD_GOOGLE_ENDPOINTS) : {};
  const FILE_MAX = 200 * 1024 * 1024;   // Drive'a doğrudan: ekipteki 10 MB sınırı yok
  const PURGE_MS = Number(process.env.KN_ICON_PURGE_MS) || 20000;
  const imagesDir = () => path.join(userDir, 'picon-images');
  const filesDir = () => path.join(userDir, 'picon-files');
  const authFile = path.join(userDir, 'google-auth.json');

  // ---- Google hesabı (kalıcı izin Windows'un kendi şifrelemesiyle saklanır) ----
  const google = new GoogleAuth({
    config: googleConfig(d.configDir || __dirname),
    endpoints: ep,
    openUrl: url => shell.openExternal(url),
    store: {
      load() {
        const w = readJSON(authFile, null); if (!w) return null;
        try { return JSON.parse(w.enc ? safeStorage.decryptString(Buffer.from(w.data, 'base64')) : Buffer.from(w.data, 'base64').toString('utf8')); } catch { return null; }
      },
      save(a) {
        const txt = JSON.stringify(a), enc = safeStorage.isEncryptionAvailable();
        writeJSONAtomic(authFile, { enc, data: (enc ? safeStorage.encryptString(txt) : Buffer.from(txt, 'utf8')).toString('base64') });
      },
      clear() { try { fs.unlinkSync(authFile); } catch {} }
    }
  });

  let backend = null, psync = null, account = '';
  const keyOf = email => 'p' + crypto.createHash('sha256').update(String(email || '').toLowerCase()).digest('hex').slice(0, 30);
  const status = () => ({
    ...google.status(),
    sync: backend ? backend.status() : null,
    ready: !!(psync && psync.status === 'online')
  });
  const pushStatus = () => toDock('picons:status', status());

  function start() {
    if (!google.connected() || psync) return;
    const email = google.status().email || 'hesap';
    account = keyOf(email);
    const localFile = path.join(userDir, `personal-drive-${account.slice(1, 13)}.json`);   // hesaba göre: başka hesap karışmaz
    const cacheFile = path.join(userDir, `personal-icons-${account.slice(1, 13)}.json`);
    const drive = new DriveClient({ getToken: () => google.token(), invalidate: () => google.invalidate(), root: ep.drive || undefined });
    backend = new DriveBackend({
      drive, pollMs: Number(process.env.NOMAD_DRIVE_POLL_MS) || 30000, debounceMs: Number(process.env.NOMAD_DRIVE_DEBOUNCE_MS) || 1500,
      store: { load: () => readJSON(localFile, null), save: s => { try { writeJSONAtomic(localFile, s); } catch {} } }
    });
    backend.on('status', pushStatus);
    let auth = readJSON(cacheFile, {}).auth || null, cache = null;
    const saveCache = () => { try { writeJSONAtomic(cacheFile, { auth, cache }); } catch {} };
    psync = new CompanySync({
      fetchImpl: backend.fetch, presenceEveryMs: 1e9,
      store: {
        loadAuth: () => auth, saveAuth: a => { auth = a; saveCache(); }, clearAuth: () => { auth = null; },
        loadCache: () => readJSON(cacheFile, {}).cache || null, saveCache: c => { cache = c; saveCache(); }
      }
    });
    psync.on('icons', (list, trash) => {
      toDock('picons:data', list, trash || []);
      fetchImages([...imageNames(list), ...(trash || []).flatMap(t => [t.preview, t.shot])].filter(Boolean));
    });
    psync.on('status', () => pushStatus());
    psync.configure({ databaseURL: 'https://kisisel.nomadapp', team: account });
    backend.start();
    psync.join(myName() || email.split('@')[0] || 'Ben').catch(e => console.error('İkonlarım açılamadı:', e));
    retryUploads();
    pushStatus();
  }
  function stop() {
    if (psync) { try { psync.stop(); } catch {} }
    if (backend) backend.stop();
    psync = null; backend = null;
    toDock('picons:data', [], []);
    pushStatus();
  }
  google.on('status', pushStatus);
  google.on('revoked', () => { stop(); if (d.toast) d.toast('Google bağlantısı düştü; İkonlarım için tekrar bağlan.'); });

  // ---- resimler (referanslar, önizlemeler): içerik özetiyle adlandırılır, yerelde önbellek ----
  const imageNames = list => (list || []).flatMap(ic => [ic.preview, ic.shot, ...(ic.refs || []), ...ic.files.map(f => f.img), ...ic.chat.flatMap(m => m.images || [])]).filter(Boolean);
  const uploadsFile = path.join(userDir, 'picon-uploads.json');
  const pendingUploads = new Set(readJSON(uploadsFile, []));
  const saveUploads = () => { try { writeJSONAtomic(uploadsFile, [...pendingUploads]); } catch {} };
  const mimeOf = name => 'image/' + path.extname(name).slice(1).toLowerCase().replace('jpg', 'jpeg');
  async function addImage(buf, ext) {
    if (!psync) return { error: 'Google hesabı bağlı değil' };
    const p = prepImage(Buffer.from(buf), ext);
    if (!p) return { error: 'Resim çok büyük (en fazla 4 MB)' };
    const name = crypto.createHash('sha1').update(p.buf).digest('hex').slice(0, 24) + '.' + p.ext;
    fs.mkdirSync(imagesDir(), { recursive: true });
    const file = path.join(imagesDir(), name);
    if (!fs.existsSync(file)) fs.writeFileSync(file, p.buf);
    makeThumb(name);
    if (!(await psync.putImage(name, p.buf, mimeOf(name)))) { pendingUploads.add(name); saveUploads(); scheduleRetry(); }
    return { name };
  }
  let retryT = null;
  const scheduleRetry = () => { if (!retryT) retryT = setTimeout(() => { retryT = null; retryUploads(); }, 60000); };
  async function retryUploads() {
    if (!psync || !pendingUploads.size) return;
    for (const name of [...pendingUploads]) {
      const f = path.join(imagesDir(), name);
      if (!fs.existsSync(f)) { pendingUploads.delete(name); continue; }
      if (await psync.putImage(name, fs.readFileSync(f), mimeOf(name))) pendingUploads.delete(name);
      else { scheduleRetry(); break; }
    }
    saveUploads();
  }
  const fetching = new Map();
  function fetchImages(names) {
    if (!psync) return;
    for (const name of new Set(names)) {
      if (!/^[0-9a-f]{24}\.(png|jpg|webp|gif|bmp)$/.test(name) || fs.existsSync(path.join(imagesDir(), name)) || d.hasImage(name)) continue;
      const st = fetching.get(name);
      if (st === 'busy' || (st && Date.now() - st < 60000)) continue;
      fetching.set(name, 'busy');
      psync.getImage(name).then(buf => {
        if (!buf || !buf.length) { fetching.set(name, Date.now()); return; }
        fs.mkdirSync(imagesDir(), { recursive: true });
        fs.writeFileSync(path.join(imagesDir(), name), Buffer.from(buf));
        makeThumb(name);
        fetching.delete(name);
        toDock('picons:imgReady', name);
      }).catch(() => fetching.set(name, Date.now()));
    }
  }

  // ---- final dosyalar: Drive'a yüklenir, bu bilgisayarda da bir kopya ----
  const localFile = (fid, name) => path.join(filesDir(), fid + path.extname(name || '').toLowerCase());
  async function fileBuffer(f) {
    const local = localFile(f.id, f.name);
    if (fs.existsSync(local)) return fs.readFileSync(local);
    const buf = psync ? await psync.getFile(f.id) : null;
    if (buf) { fs.mkdirSync(filesDir(), { recursive: true }); fs.writeFileSync(local, Buffer.from(buf)); }
    return buf ? Buffer.from(buf) : null;
  }
  async function upload(iconId, buf, name) {
    if (!psync || psync.status !== 'online') return { error: 'Google hesabı bağlı değil' };
    if (!buf || !buf.length) return { error: 'Dosya boş' };
    if (buf.length > FILE_MAX) return { error: 'Dosya çok büyük (en fazla 200 MB).' };
    const ic = psync.iconsState().find(x => x.id === iconId);
    if (!ic) return { error: 'İkon bulunamadı' };
    const fid = newId();
    const ext = path.extname(name || '').slice(1).toLowerCase();
    let img = '';
    if (/^(png|jpe?g|webp|gif|bmp)$/.test(ext)) { const r = await addImage(buf, ext).catch(() => null); if (r && r.name) img = r.name; }
    fs.mkdirSync(filesDir(), { recursive: true });
    fs.writeFileSync(localFile(fid, name), buf);
    const type = '';
    if (!(await psync.putFile(fid, buf, type, safeFile(name)))) return { error: 'Drive’a yüklenemedi (bağlantı yok olabilir). Tekrar dene.' };
    const v = ic.files.length ? Math.max(...ic.files.map(f => f.v)) + 1 : 1;
    psync.iconFileMeta(iconId, fid, { name: safeFile(name), v, size: buf.length, type, ...(img ? { img } : {}) });
    return { ok: true, id: fid, v };
  }
  // silinen dosya: kaydı hemen kalkar, Drive'daki dosya "Geri al" süresi geçince Drive çöpüne gider
  const trashFile = path.join(userDir, 'picon-file-trash.json');
  const fileTrash = readJSON(trashFile, {});
  const saveTrash = () => { try { writeJSONAtomic(trashFile, fileTrash); } catch {} };
  let purgeT = null;
  const purgeSoon = (ms = PURGE_MS + 500) => { clearTimeout(purgeT); purgeT = setTimeout(purgeFiles, ms); };
  async function purgeFiles() {
    if (!psync || psync.status !== 'online') { if (Object.keys(fileTrash).length) purgeSoon(60000); return; }
    const live = new Set(psync.iconsState().flatMap(ic => ic.files.map(f => f.id)));
    let left = false;
    for (const [fid, en] of Object.entries(fileTrash)) {
      if (live.has(fid)) { delete fileTrash[fid]; continue; }
      if (Date.now() - (Number(en.at) || 0) < PURGE_MS) { left = true; continue; }
      if (await psync.deleteFile(fid)) { delete fileTrash[fid]; try { fs.unlinkSync(localFile(fid, en.meta && en.meta.name)); } catch {} }
      else left = true;
    }
    saveTrash();
    if (left) purgeSoon(Math.min(PURGE_MS, 60000));
  }
  if (Object.keys(fileTrash).length) purgeSoon(5000);

  // ---- kanallar ----
  const S = () => psync;
  const need = fn => (...a) => (S() ? fn(...a) : null);
  ipcMain.handle('google:status', () => status());
  ipcMain.handle('google:connect', async () => {
    try { await google.connect(); start(); return status(); }
    catch (e) { return { ...status(), error: e.userError ? e.message : 'Google bağlantısı kurulamadı.' }; }
  });
  ipcMain.handle('google:disconnect', async () => { stop(); await google.disconnect(); return status(); });
  ipcMain.handle('picons:get', () => (S() ? S().iconsState() : []));
  ipcMain.handle('picons:trash', () => (S() ? S().iconTrashState() : []));
  ipcMain.on('picons:patch', (e, id, f) => need(() => S().iconPatch(id, f))());
  ipcMain.handle('picons:create', (e, fields) => { if (!S()) return null; const id = newId(); return S().iconPatch(id, { group: 'Genel', ...(fields || {}) }, { create: true }) ? id : null; });
  ipcMain.on('picons:delete', (e, id) => need(() => S().iconDelete(id))());
  ipcMain.handle('picons:restore', (e, id) => (S() && S().iconRestore(id) ? { ok: true } : { error: 'Geri getirilemedi' }));
  ipcMain.handle('picons:purge', (e, ids) => {
    if (!S()) return { error: 'Google hesabı bağlı değil' };
    let n = 0;
    for (const id of Array.isArray(ids) ? ids.slice(0, 2000) : [ids]) {
      const fids = S().iconPurge(id);
      if (fids) { n++; for (const fid of fids) fileTrash[fid] = { icon: id, at: 0 }; }
    }
    saveTrash(); purgeSoon(500);
    return n ? { ok: true, n } : { error: 'Bulunamadı' };
  });
  ipcMain.on('picons:chat', (e, id, text, images) => need(() => S().iconChatAdd(id, text, images))());
  ipcMain.on('picons:chatDelete', (e, id, mid) => need(() => S().iconChatDelete(id, mid))());
  ipcMain.on('picons:chatRestore', (e, id, m) => need(() => S().iconChatRestore(id, m))());
  ipcMain.handle('picons:image', async (e, bytes, ext) => { try { return await addImage(bytes, ext); } catch (err) { console.error(err); return { error: 'Resim eklenemedi' }; } });
  ipcMain.handle('picons:upload', async (e, id, bytes, name) => {
    try { return await upload(id, Buffer.from(bytes), String(name || 'dosya')); }
    catch (err) { console.error(err); return { error: 'Dosya yüklenemedi' }; }
  });
  ipcMain.handle('picons:pickUpload', async (e, id) => {
    const w = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showOpenDialog(w, { title: 'Dosya yükle (Google Drive’ına)', properties: ['openFile', 'multiSelections'] });
    if (r.canceled) return null;
    const out = [];
    for (const f of r.filePaths) { try { out.push(await upload(id, fs.readFileSync(f), path.basename(f))); } catch { out.push({ error: 'Dosya okunamadı: ' + path.basename(f) }); } }
    return out;
  });
  ipcMain.handle('picons:fileDelete', (e, id, fid) => {
    const f = S() && S().iconFileDelete(id, fid);
    if (!f) return { error: 'Dosya bulunamadı' };
    fileTrash[fid] = { icon: id, at: Date.now(), meta: f }; saveTrash(); purgeSoon();
    return { ok: true, v: f.v, name: f.name };
  });
  ipcMain.handle('picons:fileRestore', (e, id, fid) => {
    const en = fileTrash[fid];
    if (!en || en.icon !== id || !en.meta) return { error: 'Artık geri alınamıyor' };
    if (!S() || !S().iconFileRestore(id, en.meta)) return { error: 'Geri alınamadı (ikon silinmiş olabilir)' };
    delete fileTrash[fid]; saveTrash();
    return { ok: true };
  });
  ipcMain.handle('picons:openFile', async (e, id, fid) => {
    const ic = S() && S().iconsState().find(x => x.id === id), f = ic && ic.files.find(x => x.id === fid);
    if (!f) return { error: 'Dosya bulunamadı' };
    const buf = await fileBuffer(f).catch(() => null);
    if (!buf) return { error: 'Dosya indirilemedi (bağlantı yok olabilir)' };
    const err = await shell.openPath(localFile(f.id, f.name));
    return err ? { error: err } : { ok: true };
  });
  ipcMain.on('picons:syncNow', () => { if (backend) backend.sync(); });

  if (google.connected()) start();
  return { google, imagesDir, status, start, stop, get sync() { return psync; }, get backend() { return backend; } };
}

module.exports = { setupPersonalIcons, googleConfig };
