// Kişisel veriler kullanıcının kendi Google Drive'ında:
// - İkonlarım (kişisel ikon takibi): ekip İkonlar'ının aynısı. Dosyalar ve resimler Drive'daki "NomadApp/İkonlar" klasöründe.
// - Kişisel notlar (3.3): bilgisayardaki notes.json aynen kalır (yedekler, Claude bağlantısı); Drive'a da eşitlenir,
//   böylece telefonda Kişisel › Notlarım'da görünür. İlk eşitlemede iki tarafın birleşimi alınır, hiçbir not silinmez.
// Liste ve notlar Drive'ın uygulamaya ayrılmış gizli alanında. Ana süreçte çalışır (picons:* / google:* kanalları).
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
        if (w.enc && !safeStorage.isEncryptionAvailable()) return null;   // henüz hazır değil: dosyaya dokunma, sonra tekrar okunur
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
  // ---- kişisel notlar ↔ Drive ----
  const notesOn = !!(d.getNotes && d.applyNotes);
  let notesVer = undefined, pushT = null, notesMeta = null, imgBusy = false, checked = false;   // checked: bu açılışta notlar Drive'la karşılaştırıldı
  const metaFile = () => path.join(userDir, `personal-notes-sync-${account.slice(1, 13)}.json`);
  // bu bilgisayardaki notların son eşitlenen hâli hangi hesapta olursa olsun (hesap değişince notlar karışmasın)
  const lastSigFile = path.join(userDir, 'personal-notes-last.json');
  const saveMeta = () => { try { writeJSONAtomic(metaFile(), notesMeta); } catch {} };
  const noteImgs = dt => [...new Set((dt.tabs || []).flatMap(t => (t.notes || []).flatMap(n => n.images || [])).concat((dt.trash || []).flatMap(e => e.images || [])))];
  const toUi = dt => ({
    tabs: (dt.tabs || []).map(t => ({ id: t.id, name: t.name, color: t.color, notes: (t.notes || []).map(n => ({ ...n })) })),
    trash: Array.isArray(dt.trash) ? dt.trash : [], templates: Array.isArray(dt.templates) ? dt.templates : []
  });
  // ilk eşitleme: Drive'daki ve bu bilgisayardaki notların birleşimi (aynı not iki yerdeyse yenisi)
  function unionBoards(local, remote) {
    const tabs = remote.tabs.map(t => ({ ...t, notes: t.notes.slice() }));
    const byId = new Map(tabs.map(t => [t.id, t]));
    const where = new Map(); tabs.forEach(t => t.notes.forEach((n, i) => where.set(n.id, [t, i])));
    for (const lt of local.tabs || []) {
      let t = byId.get(lt.id);
      if (!t) { t = { id: lt.id, name: lt.name, color: lt.color, notes: [] }; tabs.push(t); byId.set(t.id, t); }
      for (const n of lt.notes || []) {
        const w = where.get(n.id);
        if (!w) { t.notes.push({ ...n }); continue; }
        if ((Number(n.t) || 0) >= (Number(w[0].notes[w[1]].t) || 0)) w[0].notes[w[1]] = { ...n };
      }
    }
    // bir tarafta çöpe atılmış not öbür tarafın eski kopyasından geri gelmesin
    const delAt = new Map(); for (const e of remote.trash.concat(local.trash || [])) if (e && e.id) delAt.set(e.id, Math.max(Number(e.at) || 0, delAt.get(e.id) || 0));
    for (const t of tabs) t.notes = t.notes.filter(n => !(delAt.get(n.id) >= (Number(n.t) || 0)));
    const trashIds = new Set(remote.trash.map(e => e.id));
    const trash = remote.trash.concat((local.trash || []).filter(e => e && !trashIds.has(e.id)));
    const tplIds = new Set(remote.templates.map(e => e.id));
    const templates = remote.templates.concat((local.templates || []).filter(e => e && !tplIds.has(e.id)));
    return { tabs, trash, templates };
  }
  function notesSynced() { return !!(backend && backend.status().lastSync > 0 && psync && psync.status === 'online'); }
  // bu bilgisayardaki notların son eşitlenen hâli: açılışta farklıysa arada eşitlenmemiş değişiklik var demektir
  const notesSig = () => crypto.createHash('sha1').update(JSON.stringify(toUi(d.getNotes()))).digest('hex');
  // değişiklikler gerçekten yazıldıktan sonra "eşitlendi" say (yazılmadan kapanırsa sonraki açılışta birleştirilir)
  let markT = null;
  function markSynced() {
    clearTimeout(markT);
    const p = psync;
    if (!p) return;
    if (pushT || Object.keys(p.pending || {}).length) { markT = setTimeout(markSynced, 150); return; }
    const s = notesSig();
    if (notesMeta.sig !== s) { notesMeta.sig = s; saveMeta(); }
    saveLast(s);
  }
  let lastSig = '';
  function saveLast(s) { if (lastSig === s) return; lastSig = s; try { writeJSONAtomic(lastSigFile, { sig: s }); } catch {} }
  function onRemoteNotes(ui) {
    if (!notesOn || !psync || psync.status !== 'online') return;   // bağlanmadan gelen boş liste notları silmesin
    if (pushT && checked) { pushNow(); ui = psync.uiState(); }   // az önce burada yazılan henüz gitmediyse önce o gitsin
    const unsynced = () => { const s = notesSig(); return notesMeta.sig !== s && readJSON(lastSigFile, {}).sig !== s; };
    if (!notesMeta.merged || (!checked && unsynced())) {
      if (!notesSynced()) return;   // Drive'daki hali henüz okunmadı: birleştirmeyi bekle
      if (d.backupNotes) d.backupNotes();   // Drive'la ilk birleştirmeden önce notların tam bir kopyası
      const merged = unionBoards(d.getNotes(), ui);
      notesVer = ui.ver;
      d.applyNotes(merged);
      psync.saveUi({ ...toUi(d.getNotes()), ver: ui.ver });
      notesMeta.merged = true; checked = true; saveMeta(); markSynced();
      pushImages();
      return;
    }
    checked = true;
    notesVer = ui.ver;
    d.applyNotes(ui); markSynced();
    fetchNoteImages(noteImgs(ui));
  }
  function notesChanged() {
    if (!notesOn || !psync || !notesMeta || !notesMeta.merged || !checked) return;
    clearTimeout(pushT);
    pushT = setTimeout(pushNow, 300);
  }
  function pushNow() {
    clearTimeout(pushT); pushT = null;
    if (!psync || !notesMeta.merged) return;
    psync.saveUi({ ...toUi(d.getNotes()), ver: notesVer });
    markSynced();
    pushImages();
  }
  // not resimleri: bu bilgisayardakiler Drive'a, Drive'dakiler (telefondan eklenen) bu bilgisayara
  async function pushImages() {
    if (imgBusy || !psync || psync.status !== 'online' || !d.notesImagesDir) return;
    imgBusy = true;
    try {
      const done = new Set(notesMeta.images || []);
      for (const name of noteImgs(d.getNotes())) {
        if (done.has(name) || !/^[\w.-]+\.(png|jpe?g|webp|gif|bmp)$/i.test(name)) continue;
        const f = path.join(d.notesImagesDir(), name);
        if (!fs.existsSync(f)) continue;
        if (!(await psync.putImage(name, fs.readFileSync(f), mimeOf(name)))) break;
        done.add(name); notesMeta.images = [...done]; saveMeta();
      }
    } finally { imgBusy = false; }
  }
  const noteImgFetch = new Map();
  function fetchNoteImages(names) {
    if (!psync || !d.notesImagesDir) return;
    for (const name of names) {
      if (!/^[\w.-]+\.(png|jpe?g|webp|gif|bmp)$/i.test(name) || d.hasImage(name)) continue;
      const st = noteImgFetch.get(name);
      if (st === 'busy' || (st && Date.now() - st < 60000)) continue;
      noteImgFetch.set(name, 'busy');
      psync.getImage(name).then(buf => {
        if (!buf || !buf.length) { noteImgFetch.set(name, Date.now()); return; }
        fs.mkdirSync(d.notesImagesDir(), { recursive: true });
        fs.writeFileSync(path.join(d.notesImagesDir(), name), Buffer.from(buf));
        makeThumb(name);
        noteImgFetch.delete(name);
        notesMeta.images = [...new Set([...(notesMeta.images || []), name])]; saveMeta();
        toDock('company:imgReady', name);
      }).catch(() => noteImgFetch.set(name, Date.now()));
    }
  }
  const keyOf = email => 'p' + crypto.createHash('sha256').update(String(email || '').toLowerCase()).digest('hex').slice(0, 30);
  // ---- profil: ekipte görünen ad Google hesabına bağlı, Drive'da tutulur (bilgisayar ve telefon aynı adı kullanır) ----
  let profileName = '', profileSeen = 0;
  const profileUrl = () => `https://kisisel.nomadapp/teams/${account}/profile.json`;
  const emailName = () => { const e = String(google.status().email || '').split('@')[0]; return e ? e[0].toLocaleUpperCase('tr') + e.slice(1) : 'Ben'; };
  async function setProfileName(n) {
    n = String(n || '').trim().slice(0, 40);
    if (!n || !backend) return;
    profileName = n; pushStatus();
    await backend.fetch(profileUrl(), { method: 'PATCH', body: JSON.stringify({ name: n, at: Date.now() }) }).catch(() => {});
  }
  async function syncProfile() {
    if (!backend || !(backend.status().lastSync > 0)) return;
    try {
      const p = await (await backend.fetch(profileUrl())).json();
      const team = d.teamName ? d.teamName() : '';
      if (p && typeof p.name === 'string' && p.name.trim()) {
        if (p.name !== profileName) { profileName = p.name; pushStatus(); }
        if (team && team !== p.name && d.setTeamName) d.setTeamName(p.name);   // başka cihazda ad değişti
      } else await setProfileName(team || emailName());
    } catch {}
  }
  const status = () => ({
    ...google.status(), profileName,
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
    backend.on('status', s => { pushStatus(); if (s && s.lastSync && s.lastSync !== profileSeen) { profileSeen = s.lastSync; syncProfile(); } });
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
    psync.on('status', () => { pushStatus(); if (psync && psync.status === 'online') { pushImages(); if (notesMeta && !notesMeta.merged) onRemoteNotes(psync.uiState()); } });
    notesMeta = readJSON(metaFile(), {}) || {};
    notesVer = undefined; checked = false;
    // notlardaki bir hata İkonlarım'ın açılmasını engellemesin
    if (notesOn) psync.on('data', ui => { try { onRemoteNotes(ui); } catch (e) { console.error(e); if (d.log) d.log('kişisel notlar eşitlenemedi: ' + (e.stack || e)); } });
    backend.on('status', s => { if (s && s.lastSync && notesMeta && !notesMeta.merged && psync && psync.status === 'online') onRemoteNotes(psync.uiState()); });
    psync.configure({ databaseURL: 'https://kisisel.nomadapp', team: account });
    backend.start();
    psync.join(myName() || email.split('@')[0] || 'Ben').catch(e => console.error('İkonlarım açılamadı:', e));
    retryUploads();
    pushStatus();
  }
  function stop() {
    clearTimeout(markT);   // gönderilemeyen değişiklik "eşitlendi" sayılmaz; tekrar bağlanınca birleştirilir
    if (psync) { try { psync.stop(); } catch {} }
    if (backend) backend.stop();
    psync = null; backend = null; clearTimeout(pushT); pushT = null; profileName = ''; profileSeen = 0;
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
    const b = Buffer.from(buf), s = d.shrinkImage ? await d.shrinkImage(b, ext) : null;   // büyük resim: arka planda küçült
    if (!psync) return { error: 'Google hesabı bağlı değil' };
    const p = s && s.buf && s.buf.length <= 4e6 ? s : prepImage(b, ext);
    if (!p) return { error: 'Resim çok büyük (en fazla 4 MB)' };
    const name = crypto.createHash('sha1').update(p.buf).digest('hex').slice(0, 24) + '.' + p.ext;
    fs.mkdirSync(imagesDir(), { recursive: true });
    const file = path.join(imagesDir(), name);
    if (!fs.existsSync(file)) fs.writeFileSync(file, p.buf);
    if (p.thumb) d.saveThumb(imagesDir(), name, p.thumb); else makeThumb(name);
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
    try {
      await google.connect();
      if (psync && keyOf(google.status().email) !== account) stop();   // başka hesapla girildi: eskisi kapanır
      start(); return status();
    }
    catch (e) { return { ...status(), error: e.userError ? e.message : 'Google bağlantısı kurulamadı.' }; }
  });
  ipcMain.handle('google:disconnect', async () => { stop(); await google.disconnect(); return status(); });
  ipcMain.handle('picons:get', () => (S() ? S().iconsState() : []));
  ipcMain.handle('picons:trash', () => (S() ? S().iconTrashState() : []));
  ipcMain.on('picons:patch', (e, id, f) => need(() => {
    S().iconPatch(id, f);
    if (f && f.fileNames && backend) { const ic = S().iconsState().find(x => x.id === id); for (const x of (ic ? ic.files : [])) if (x.id in f.fileNames) backend.renameFile(x.id, x.name); }
  })());
  ipcMain.on('picons:groupColor', (e, name, color) => need(() => S().iconGroupColor(name, color))());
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

  // Kayıtlı Google izni Windows'un şifrelemesiyle saklı; şifre çözme uygulama hazır olunca çalışır (önceden okununca giriş kaybolmuş sanılıyordu).
  // Notlar da okunmuş olmalı: önce başlarsa eşitleme yarıda kalıp İkonlarım "Yükleniyor…"da takılıyordu
  const ready = d.whenReady ? d.whenReady() : Promise.resolve();
  ready.then(() => { google.reload(); if (google.connected()) start(); pushStatus(); }).catch(e => { console.error(e); if (d.log) d.log('Google Drive bölümü açılamadı: ' + ((e && e.stack) || e)); });
  return { google, imagesDir, status, start, stop, notesChanged, setProfileName, get sync() { return psync; }, get backend() { return backend; } };
}

module.exports = { setupPersonalIcons, googleConfig };
