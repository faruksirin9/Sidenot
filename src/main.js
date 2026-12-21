// NomadApp (eski adları Sidenote, Kenar Notları) — ana süreç
const {
  app, BrowserWindow, ipcMain, screen, globalShortcut, Tray, Menu,
  nativeImage, shell, dialog, protocol, net, clipboard, safeStorage, nativeTheme, Notification
} = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { setupPersonalIcons } = require('./picons');
const http = require('http');
const crypto = require('crypto');
const { execFile } = require('child_process');
const notesOps = require('./ops');
const { CompanySync, parseConnection, connectionCode, newTeamKey } = require('./company');

// kref:// — notlardaki resimleri güvenli şekilde sunmak için kendi protokolümüz
protocol.registerSchemesAsPrivileged([
  { scheme: 'kref', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }
]);

// Veriler %APPDATA%\KenarNotlari altında kalır (eski adla; ad değişse de notlar taşınmasın diye)
app.setPath('userData', path.join(app.getPath('appData'), 'KenarNotlari'));
app.setAppUserModelId('com.kenarnotlari.app');

// ---------- açılış günlüğü ----------
// Windows açılışında başladı mı, kapanırken ne oldu, hata var mı: %APPDATA%\KenarNotlari\startup.log (son 200 satır)
const START_LOG = path.join(app.getPath('userData'), 'startup.log');
const LOGIN_ARG = '--sidenote-login';   // Windows açılış kaydına eklenir; böylece açılışta başladığı anlaşılır
const LOGIN_ARG_V = 1;                    // açılış kaydının biçimi (1: işaretli); değişince kayıt bir kez yeniden yazılır
function startLog(msg) {
  try {
    let lines = [];
    try { lines = fs.readFileSync(START_LOG, 'utf8').split(/\r?\n/).filter(Boolean); } catch {}
    lines.push(new Date().toISOString() + ' ' + String(msg).replace(/\s+/g, ' ').slice(0, 500));
    fs.mkdirSync(path.dirname(START_LOG), { recursive: true });
    fs.writeFileSync(START_LOG, lines.slice(-200).join('\n') + '\n');
  } catch {}
}
process.on('uncaughtExceptionMonitor', e => startLog('HATA: ' + ((e && e.stack) || e)));
const launchedAtLogin = process.argv.includes(LOGIN_ARG);

if (!app.requestSingleInstanceLock()) {
  startLog(`ikinci kopya açılmak istedi, kapatıldı (${launchedAtLogin ? 'Windows açılışı' : 'elle'})`);
  app.quit();
} else {
  startLog(`başladı · v${app.getVersion()} · ${launchedAtLogin ? 'Windows açılışında' : 'elle açıldı'} · ${process.execPath}`);
  start();
}

function start() {
  // ---------- sabitler ----------
  // Ekran kenarındaki ince ray + yanında açılan iki sütunlu panel
  const RAIL_W = 20, PANEL_W = 480, GAP = 8, PAD = 16, PANEL_H_MAX = 720;
  const WIN_EDGE_W = RAIL_W + GAP + PANEL_W + PAD;            // ray ekran kenarına yaslı
  const WIN_FLOAT_W = PAD + RAIL_W + GAP + PANEL_W + PAD;     // serbest konumda iki yanda da boşluk
  const SNAP_PX = 70;           // kenara bu kadar yakın bırakılırsa yapışır
  const BACKUP_KEEP = 7;

  const ASSETS = path.join(__dirname, '..', 'assets');
  const userDir = app.getPath('userData');
  const settingsFile = path.join(userDir, 'settings.json');

  const DEFAULT_SETTINGS = {
    pos: { displayId: null, sig: null, mode: 'left', xRatio: 0.5, yRatio: 0.5 },
    autoHide: true,
    dataDir: null,
    hotkeyToggle: 'Control+Alt+Space',
    hotkeyQuick: 'Control+Alt+N',
    refs: [],
    stickies: [],
    panelPinned: true,
    theme: 'night',
    gameMode: false,
    stayBehind: false,   // açıkken pencereler her zaman üstte değil, diğer pencerelerin arkasında kalabilir
    appMode: true,       // 2.0: NomadApp normal bir uygulama penceresi (false: eski kenar çubuğu / ray)
    appBounds: null, appMax: false,
    fonts: { panelFamily: 'ui', panelSize: 14, stickyFamily: 'print', stickySize: 15 }
  };
  const FONT_KEYS = ['ui', 'print', 'ink', 'georgia', 'bahn', 'mono'];
  const clampSize = v => Math.max(10, Math.min(28, Math.round(Number(v) * 2) / 2));
  // yazı tipi: hazır anahtar ya da bilgisayarda kurulu bir yazı tipinin adı
  const BAD_FONT_CHARS = /[\u0000-\u001f"'\;{}<>]/g;
  const validFont = v => FONT_KEYS.includes(v) || (typeof v === 'string' && v.trim().length > 0 && v.length <= 80 && !new RegExp(BAD_FONT_CHARS.source).test(v));
  const HEX = c => (/^#[0-9a-f]{6}$/i.test(String(c || '')) ? String(c).toUpperCase() : null);
  const IMG_EXT = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'];
  const IMG_RE = /\.(png|jpe?g|webp|gif|bmp)$/i;

  let settings, data, dock, quick, tray;
  let saveTimer = null, drag = null, hidden = false, quitting = false;
  let allowClose = false;   // güncelleme kurulurken / Windows kapanırken uygulama penceresi tepsiye inmez, kapanır
  const refWins = new Set();

  // ---------- revizyon: ana süreçte yapılan değişikliklerin panel kaydıyla ezilmemesi ----------
  // Hızlı not ve yapışkan not değişiklikleri ana süreçte olur. Panel o değişikliği görmeden eski
  // veriyi kaydederse, panelin görmediği değişiklikler gelen verinin üstüne yeniden uygulanır.
  let rev = 0;
  let pending = [];                 // { rev, apply(d) }
  function mainChange(apply) {
    apply(data);              // hata fırlatırsa hiçbir şey kaydedilmez
    rev++;
    data.rev = rev;
    pending.push({ rev, apply });
    if (pending.length > 200) pending = pending.slice(-200);
  }
  const stickyWins = new Map();   // not id → yapışkan not penceresi

  // ---------- dosya yardımcıları ----------
  function readJSON(file, fallback) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
  }
  function writeJSONAtomic(file, obj) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
    fs.renameSync(tmp, file);
  }
  const dataDir = () => settings.dataDir || userDir;
  const notesFile = () => path.join(dataDir(), 'notes.json');
  const backupDir = () => path.join(dataDir(), 'backups');
  const imagesDir = () => path.join(dataDir(), 'images');

  // ---------- notlardaki resimler ----------
  const allNotes = () => (data && data.tabs || []).flatMap(t => t.notes || []);
  const norm = p => path.resolve(p).toLowerCase();

  function newImageName(ext) {
    const e = IMG_EXT.includes(String(ext).toLowerCase()) ? String(ext).toLowerCase() : 'png';
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}.${e}`;
  }
  async function storeImageBuffer(buf, ext) {
    fs.mkdirSync(imagesDir(), { recursive: true });
    const name = newImageName(ext);
    const s = await shrinkImage(buf, ext);
    if (s) saveThumb(imagesDir(), name, s.thumb);
    fs.writeFileSync(path.join(imagesDir(), name), buf);
    makeThumb(name);
    return name;
  }

  // ---------- küçük resim kopyaları ----------
  // Notta tam boyutlu resim yerine ~400 px'lik JPEG kopya gösterilir; bellek ve açılış hızı için.
  const THUMB_W = 400;
  const thumbsDir = () => path.join(imagesDir(), 'thumbs');
  // Ekip notlarının resimleri kişisel veri klasörüne karışmasın: ayrı klasörde (yalnızca bu bilgisayarda önbellek)
  const teamImagesDir = () => path.join(userDir, 'team-images');
  // İkonlarım (Google Drive'daki kişisel ikonlar) resimlerinin bu bilgisayardaki kopyası
  const piconImagesDir = () => path.join(userDir, 'picon-images');
  // resmin bulunduğu klasör (önce kişisel, sonra ekip, sonra İkonlarım)
  const imgDirOf = name => {
    const b = path.basename(name);
    for (const d of [imagesDir(), teamImagesDir(), piconImagesDir()]) if (fs.existsSync(path.join(d, b))) return d;
    return null;
  };

  // Küçük kopyayı üretir; üretilemezse (desteklenmeyen biçim vb.) null döner ve orijinal kullanılır
  function makeThumb(name) {
    try {
      const dir = imgDirOf(name);
      if (!dir) return null;
      const out = path.join(dir, 'thumbs', path.basename(name) + '.jpg');
      if (fs.existsSync(out)) return out;
      const img = nativeImage.createFromPath(path.join(dir, path.basename(name)));
      if (img.isEmpty()) return null;
      const { width, height } = img.getSize();
      if (!width || !height) return null;
      const small = width > THUMB_W ? img.resize({ width: THUMB_W, quality: 'good' }) : img;
      fs.mkdirSync(path.join(dir, 'thumbs'), { recursive: true });
      fs.writeFileSync(out, small.toJPEG(82));
      return out;
    } catch (e) { console.error('Küçük resim üretilemedi:', e); return null; }
  }

  // ---------- büyük resimler ana süreci dondurmasın ----------
  // Çözme, küçültme ve kaydetme işini panel penceresi arka planda yapar (tarayıcının kendi resim iş parçacıkları).
  // Pencere hazır değilse ya da yanıt vermezse null döner, iş eskisi gibi burada yapılır.
  const SHRINK_MIN = 6e5;   // bundan küçük resimler zaten çabuk
  let shrinkWc = null, shrinkSeq = 0;
  const shrinkWait = new Map();
  ipcMain.on('img:shrinkReady', e => { shrinkWc = e.sender; });
  ipcMain.on('img:shrunk', (e, id, r) => { const f = shrinkWait.get(id); if (f) f(r); });
  function shrinkImage(buf, ext, max) {
    const wc = dock && !dock.isDestroyed() ? dock.webContents : null;
    ext = String(ext || 'png').toLowerCase();
    if (!wc || wc !== shrinkWc || buf.length < SHRINK_MIN || !/^(png|jpe?g|webp|bmp)$/.test(ext)) return Promise.resolve(null);
    return new Promise(res => {
      const id = ++shrinkSeq;
      const end = r => { clearTimeout(t); shrinkWait.delete(id); res(r && r.thumb ? { buf: r.bytes ? Buffer.from(r.bytes) : null, ext: r.ext, thumb: Buffer.from(r.thumb) } : null); };
      const t = setTimeout(() => end(null), 15000);
      shrinkWait.set(id, end);
      wc.send('img:shrink', id, buf, ext.replace('jpeg', 'jpg'), { max: max || 0, keep: 1.2e6, thumb: THUMB_W });
    });
  }
  function saveThumb(dir, name, buf) {
    try { fs.mkdirSync(path.join(dir, 'thumbs'), { recursive: true }); fs.writeFileSync(path.join(dir, 'thumbs', name + '.jpg'), buf); } catch {}
  }

  // Hiçbir notun kullanmadığı, bir günden eski resim dosyalarını temizle
  function cleanupImages() {
    try {
      if (!fs.existsSync(imagesDir())) return;
      const used = new Set(allNotes().flatMap(n => n.images || []));
      (settings.refs || []).forEach(r => { const m = /^kref:\/\/img\/(.+)$/.exec(r.src || ''); if (m) used.add(decodeURIComponent(m[1])); });
      // yedekler 7 gün tutuluyor; resimleri ondan uzun sakla ki yedekten dönünce resimler de gelsin
      const dayAgo = Date.now() - (BACKUP_KEEP + 2) * 86400e3;
      for (const d of fs.readdirSync(imagesDir(), { withFileTypes: true })) {
        if (!d.isFile()) continue;
        const full = path.join(imagesDir(), d.name);
        if (!used.has(d.name) && fs.statSync(full).mtimeMs < dayAgo) fs.unlinkSync(full);
      }
      // orijinali silinmiş küçük kopyaları da kaldır
      if (fs.existsSync(thumbsDir())) {
        for (const f of fs.readdirSync(thumbsDir())) {
          const orig = f.replace(/\.jpg$/, '');
          if (!fs.existsSync(path.join(imagesDir(), orig))) { try { fs.unlinkSync(path.join(thumbsDir(), f)); } catch {} }
        }
      }
    } catch (e) { console.error('Resim temizliği:', e); }
  }

  function seedData() {
    const now = Date.now(), id = () => Math.random().toString(36).slice(2, 10);
    return {
      tabs: [
        { id: id(), name: 'Başlangıç', color: '#D9BA7A', notes: [
          { id: id(), text: 'NomadApp’a hoş geldin\n[ ] Bir sütunun altındaki “Kart ekle” ile not yaz\n[ ] Kartı tutup başka bir sütuna sürükle\n[ ] Ctrl+K ile kartlarda ara', pinned: true, t: now },
          { id: id(), text: 'Her sekme bir sütun. En sağdaki “Sütun ekle” ile yeni sekme açabilirsin.\nCtrl+Alt+N: hızlı not · Ctrl+Alt+Space: NomadApp’ı öne getir', pinned: false, t: now - 1000 }
        ] },
        { id: id(), name: 'Notlar', color: '#86AED6', notes: [] }
      ],
      active: null
    };
  }

  function loadData() {
    const d = readJSON(notesFile(), null);
    if (!d || !Array.isArray(d.tabs)) return seedData();
    // çöp kutusunda 30 günü dolanlar tamamen silinir
    if (Array.isArray(d.trash)) { const cut = Date.now() - 30 * 864e5; d.trash = d.trash.filter(e => e && typeof e === 'object' && e.id && Number(e.at) > cut); }
    return d;
  }

  let backupDay = null;
  function dailyBackup() {
    const today = new Date().toISOString().slice(0, 10);
    if (backupDay === today + '|' + dataDir()) return;          // bugünkü yedek zaten alındı
    try {
      if (!fs.existsSync(notesFile())) return;
      fs.mkdirSync(backupDir(), { recursive: true });
      const day = new Date().toISOString().slice(0, 10);
      const target = path.join(backupDir(), `notes-${day}.json`);
      if (!fs.existsSync(target)) fs.copyFileSync(notesFile(), target);
      const files = fs.readdirSync(backupDir()).filter(f => /^notes-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
      files.slice(0, Math.max(0, files.length - BACKUP_KEEP))
        .forEach(f => fs.unlinkSync(path.join(backupDir(), f)));
      backupDay = today + '|' + dataDir();
    } catch (e) { console.error('Yedek alınamadı:', e); }
  }

  function saveDataNow() {
    clearTimeout(saveTimer); saveTimer = null;
    try { dailyBackup(); writeJSONAtomic(notesFile(), data); }
    catch (e) { console.error('Kayıt hatası:', e); notify('Notlar kaydedilemedi: ' + e.message); }
  }
  let notesHook = null;   // kişisel notlar Drive'a eşitlenirken (picons.js) her değişiklikte çağrılır
  function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(saveDataNow, 400); if (notesHook) notesHook(); }
  function saveSettings() { try { writeJSONAtomic(settingsFile, settings); } catch (e) { console.error(e); } }

  // ---------- ekranlar ----------
  const sigOf = d => `${d.bounds.x},${d.bounds.y},${d.bounds.width}x${d.bounds.height}`;
  function sortedDisplays() {
    return screen.getAllDisplays().slice().sort((a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y);
  }
  function findDisplay(pos) {
    const all = screen.getAllDisplays();
    return all.find(d => d.id === pos.displayId)
      || all.find(d => sigOf(d) === pos.sig)
      || screen.getPrimaryDisplay();
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function computeLayout() {
    const pos = settings.pos;
    const d = findDisplay(pos), wa = d.workArea;
    // Üst kenar: yatay ray ekranın tepesine yaslı, panel altına açılır
    if (pos.mode === 'top') {
      const winW = Math.min(wa.width, PANEL_W + 2 * PAD);
      const winH = Math.min(wa.height, RAIL_W + GAP + PANEL_H_MAX + PAD);
      const cx = wa.x + clamp(pos.xRatio, 0.04, 0.96) * wa.width;
      const winX = Math.round(clamp(cx - winW / 2, wa.x, wa.x + wa.width - winW));
      return {
        bounds: { x: winX, y: wa.y, width: winW, height: winH },
        side: 'bottom', mode: 'top',
        barCenterX: Math.round(cx - winX), barCenterY: RAIL_W / 2,
        railX: null, panelX: PAD, panelMaxH: PANEL_H_MAX
      };
    }
    // Sol / sağ kenar: ray ekran kenarına yaslı (fareyle kenara çarpınca bulunur), panel yanında
    if (pos.mode === 'left' || pos.mode === 'right') {
      const left = pos.mode === 'left';
      return {
        bounds: { x: left ? wa.x : wa.x + wa.width - WIN_EDGE_W, y: wa.y, width: WIN_EDGE_W, height: wa.height },
        side: left ? 'right' : 'left', mode: pos.mode,
        railX: left ? 0 : WIN_EDGE_W - RAIL_W, panelX: left ? RAIL_W + GAP : PAD, panelMaxH: PANEL_H_MAX,
        barCenterY: Math.round(clamp(pos.yRatio, 0, 1) * wa.height)
      };
    }
    // Serbest: ray sürüklenip bırakıldığı yerde, panel ekranın geniş tarafına açılır
    const barX = wa.x + clamp(Math.round(pos.xRatio * wa.width), PAD, wa.width - RAIL_W - PAD);
    const side = (barX - wa.x + RAIL_W / 2) < wa.width / 2 ? 'right' : 'left';
    const winX = side === 'right' ? barX - PAD : barX - PAD - PANEL_W - GAP;
    return {
      bounds: { x: Math.round(winX), y: wa.y, width: WIN_FLOAT_W, height: wa.height },
      side, mode: 'float',
      railX: side === 'right' ? PAD : PAD + PANEL_W + GAP, panelX: side === 'right' ? PAD + RAIL_W + GAP : PAD, panelMaxH: PANEL_H_MAX,
      barCenterY: Math.round(clamp(pos.yRatio, 0, 1) * wa.height)
    };
  }

  function applyLayout() {
    if (!dock || drag || dock.isApp) return;
    const l = computeLayout();
    dock.setBounds(l.bounds);
    dock.webContents.send('layout', l);
  }

  // ---------- her zaman üstte ----------
  // Windows'ta pencerenin odaklanabilirliği değişince "her zaman üstte" bayrağı düşebiliyor;
  // ayrıca bazı uygulamalar kendini sonradan en üste alıyor. Bu yüzden bayrak her fırsatta
  // yeniden veriliyor ve kısa aralıklarla kontrol ediliyor.
  // "Arkada kalabilir" açıkken (PureRef'teki gibi) hiçbir pencere üstte tutulmaz; kısayol, tepsi ya da
  // panelin açılması onu bir kez öne getirir, başka pencereye tıklayınca yine arkada kalır.
  const DOCK_LEVEL = 'screen-saver';
  // Resimler ve yapışkan notlar: 'floating' kullanma. Windows'ta o seviye pencereyi görev çubuğunun hemen altına koyar;
  // görev çubuğu arkadayken (ekranı kaplayan pencere varken) resim de arkaya düşüyor, sonra yine öne alınıp gelip gidiyordu.
  const FLOAT_LEVEL = 'pop-up-menu';
  const onTop = () => !settings.stayBehind;
  function setDockFocusable(v) {
    if (!dock || dock.isDestroyed() || dock.isApp) return;
    dock.setFocusable(v);
    if (onTop()) dock.setAlwaysOnTop(true, DOCK_LEVEL);
  }
  function keepOnTop() {
    if (!onTop()) return;
    if (dock && !dock.isDestroyed() && !dock.isApp && dock.isVisible() && !dock.isAlwaysOnTop()) dock.setAlwaysOnTop(true, DOCK_LEVEL);
    for (const w of [...stickyWins.values(), ...refWins]) {
      if (w && !w.isDestroyed() && !w.isAlwaysOnTop()) w.setAlwaysOnTop(true, FLOAT_LEVEL);
    }
  }
  // ayar değişince bütün pencerelere uygula
  function applyOnTop() {
    const top = onTop();
    if (dock && !dock.isDestroyed() && !dock.isApp) { if (top) { dock.setAlwaysOnTop(true, DOCK_LEVEL); dock.moveTop(); } else dock.setAlwaysOnTop(false); }
    for (const w of [...stickyWins.values(), ...refWins]) {
      if (!w || w.isDestroyed()) continue;
      if (top) w.setAlwaysOnTop(true, FLOAT_LEVEL); else w.setAlwaysOnTop(false);
    }
  }
  // arkada kalma açıkken öne getir (odağı çalmadan)
  function raiseDock() {
    if (isApp()) { showApp(); return; }
    if (onTop() || !dock || dock.isDestroyed()) return;
    dock.setAlwaysOnTop(true, DOCK_LEVEL); dock.moveTop(); dock.setAlwaysOnTop(false);
  }

  // ---------- pencereler ----------
  const webPrefs = {
    preload: path.join(__dirname, 'preload.js'),
    contextIsolation: true, nodeIntegration: false, sandbox: true
  };

  // ---------- uygulama penceresi (2.0) ----------
  // NomadApp'ın ana penceresi: solda menü, sağda her sekmenin bir sütun olduğu pano (dock.html?app=1).
  // Ana süreçte "dock" bu penceredir; ray kipine özgü işler (fare geçirgenliği, kenara yaslama) yapılmaz.
  const APP_BAR = 38;   // üst çubuk; sağında Windows'un pencere düğmeleri
  const isApp = () => settings.appMode !== false;
  function appBoundsDefault() {
    const wa = findDisplay(settings.pos).workArea;
    const width = Math.min(1360, Math.round(wa.width * 0.84)), height = Math.min(880, Math.round(wa.height * 0.86));
    return { x: Math.round(wa.x + (wa.width - width) / 2), y: Math.round(wa.y + (wa.height - height) / 2), width, height };
  }
  const onSomeDisplay = b => !!b && [b.x, b.y, b.width, b.height].every(Number.isFinite) && screen.getAllDisplays().some(d => {
    const a = d.workArea; return b.x < a.x + a.width - 60 && b.x + b.width > a.x + 60 && b.y < a.y + a.height - 40 && b.y + 40 > a.y;
  });
  function createAppWindow(inactive) {
    const b = onSomeDisplay(settings.appBounds) ? settings.appBounds : appBoundsDefault();
    const dark = themeIsDark();
    const w = dock = new BrowserWindow({
      x: Math.round(b.x), y: Math.round(b.y), width: Math.max(760, Math.round(b.width)), height: Math.max(480, Math.round(b.height)),
      minWidth: 760, minHeight: 480, title: 'NomadApp', show: false, autoHideMenuBar: true,
      backgroundColor: dark ? '#1E222B' : '#F8F5EF',
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: dark ? '#191C23' : '#F1ECE3', symbolColor: dark ? '#DCE1E8' : '#2B2925', height: APP_BAR },
      icon: path.join(ASSETS, 'icon.png'), webPreferences: webPrefs
    });
    w.isApp = true;
    w.loadFile(path.join(__dirname, 'dock.html'), { query: { app: '1' } });
    w.once('ready-to-show', () => {
      if (w.isDestroyed()) return;
      if (settings.appMax) w.maximize();
      if (hidden) return;                       // tepside başlaması istendi
      if (inactive) w.showInactive(); else { w.show(); w.focus(); }
    });
    let t = null;
    const remember = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        if (w.isDestroyed()) return;
        try { settings.appBounds = w.getNormalBounds ? w.getNormalBounds() : w.getBounds(); settings.appMax = w.isMaximized(); saveSettings(); } catch {}
      }, 400);
    };
    for (const ev of ['moved', 'resized', 'maximize', 'unmaximize']) w.on(ev, remember);
    // kapatınca tepside çalışmaya devam eder: hatırlatıcılar, ekip bildirimleri, yapışkan notlar
    w.on('query-session-end', () => { allowClose = true; });
    w.on('session-end', () => { allowClose = true; });
    w.on('close', e => {
      if (quitting || allowClose || w.switching) return;
      e.preventDefault();
      w.hide(); hidden = true; rebuildTray();
      if (!settings.trayHint) {
        settings.trayHint = true; saveSettings();
        popNotify('NomadApp tepside çalışıyor', 'Hatırlatıcılar ve ekip bildirimleri gelmeye devam eder. Tamamen kapatmak için tepsideki simgeye sağ tıkla › Çıkış.', () => showApp());
      }
    });
    w.on('closed', () => { if (dock === w) dock = null; });
    return w;
  }
  function showApp() {
    if (!isApp()) return;
    hidden = false;
    if (!dock || dock.isDestroyed()) { createDock(); rebuildTray(); return; }
    if (dock.isMinimized()) dock.restore();
    dock.show(); dock.focus();
    rebuildTray();
  }
  // kısayol: öndeyse gizle, değilse öne getir
  function toggleApp() {
    if (dock && !dock.isDestroyed() && dock.isVisible() && !dock.isMinimized() && dock.isFocused()) { dock.hide(); hidden = true; rebuildTray(); }
    else showApp();
  }
  // uygulama penceresi ↔ kenar çubuğu
  function switchMode(app) {
    if (isApp() === !!app) return;
    settings.appMode = !!app; saveSettings();
    const old = dock;
    if (old && !old.isDestroyed()) { old.switching = true; try { old.hide(); } catch {} }
    // eski pencerenin bekleyen kaydı gitsin (panel kaydı kısa süre bekletir)
    setTimeout(() => {
      if (old && !old.isDestroyed()) old.destroy();
      if (dock === old) dock = null;
      hidden = false; drag = null;
      createDock();
      rebuildTray(); pushSettings();
    }, 600);
  }

  function createDock() {
    if (isApp()) return createAppWindow(launchedAtLogin);
    const l = computeLayout();
    dock = new BrowserWindow({
      ...l.bounds,
      frame: false, transparent: true, backgroundColor: '#00000000',
      resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
      skipTaskbar: true, alwaysOnTop: onTop(), focusable: false, hasShadow: false, show: false,
      webPreferences: webPrefs
    });
    if (onTop()) dock.setAlwaysOnTop(true, DOCK_LEVEL);
    // bayrak düşerse hemen geri ver (arkada kalma kapalıyken)
    dock.on('always-on-top-changed', (e, isTop) => {
      if (!isTop && onTop()) setTimeout(() => { if (dock && !dock.isDestroyed() && onTop()) dock.setAlwaysOnTop(true, DOCK_LEVEL); }, 0);
    });
    dock.setIgnoreMouseEvents(true, { forward: true });
    dock.loadFile(path.join(__dirname, 'dock.html'));
    dock.once('ready-to-show', () => { dock.showInactive(); applyLayout(); });
    dock.on('blur', () => {
      if (!dock.isDestroyed()) { dock.webContents.send('dock:blur'); setDockFocusable(false); }
    });
  }

  function showQuick() {
    const pt = screen.getCursorScreenPoint();
    const wa = screen.getDisplayNearestPoint(pt).workArea;
    const w = 540, h = 240;
    const bounds = { x: Math.round(wa.x + (wa.width - w) / 2), y: Math.round(wa.y + wa.height * 0.25), width: w, height: h };
    const open = () => { quick.setBounds(bounds); quick.show(); quick.focus(); quick.webContents.send('quick:open', data, normTheme(settings.theme), settings.customTheme || null); };
    if (quick && !quick.isDestroyed()) return open();
    quick = new BrowserWindow({
      ...bounds, frame: false, transparent: true, backgroundColor: '#00000000',
      resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
      skipTaskbar: true, alwaysOnTop: true, show: false, webPreferences: webPrefs
    });
    quick.setAlwaysOnTop(true, 'pop-up-menu');
    quick.loadFile(path.join(__dirname, 'quick.html'));
    quick.webContents.once('did-finish-load', open);
    quick.on('blur', () => quick.hide());
  }

  function identifyDisplays() {
    sortedDisplays().forEach((d, i) => {
      const w = new BrowserWindow({
        x: d.bounds.x + Math.round(d.bounds.width / 2) - 110, y: d.bounds.y + Math.round(d.bounds.height / 2) - 110,
        width: 220, height: 220, frame: false, transparent: true, backgroundColor: '#00000000',
        alwaysOnTop: true, focusable: false, skipTaskbar: true, resizable: false, show: false
      });
      w.setIgnoreMouseEvents(true);
      const html = `<body style="margin:0;display:grid;place-items:center;height:100vh;background:transparent">
        <div style="width:200px;height:200px;border-radius:40px;background:rgba(30,34,43,.92);color:#E2B062;
        font:700 120px Segoe UI,sans-serif;display:grid;place-items:center">${i + 1}</div></body>`;
      w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
      w.once('ready-to-show', () => w.showInactive());
      setTimeout(() => { if (!w.isDestroyed()) w.close(); }, 2200);
    });
  }

  // ---------- sürükleyerek taşıma ----------
  function dragStart(barRect) {
    if (!dock) return;
    const cur = screen.getCursorScreenPoint();
    const b = dock.getBounds();
    drag = { startCur: cur, startBounds: b, barRect, timer: null };
    dock.setIgnoreMouseEvents(false);
    drag.timer = setInterval(() => {
      const c = screen.getCursorScreenPoint();
      dock.setBounds({
        x: b.x + (c.x - cur.x), y: b.y + (c.y - cur.y),
        width: b.width, height: b.height
      });
    }, 16);
  }

  function dragEnd() {
    if (!drag) return;
    clearInterval(drag.timer);
    const b = dock.getBounds(), r = drag.barRect;
    drag = null;
    const barX = b.x + r.x, barCY = b.y + r.y + r.height / 2;
    const d = screen.getDisplayNearestPoint({ x: Math.round(barX + r.width / 2), y: Math.round(barCY) });
    const wa = d.workArea;
    // en yakın kenara yapış (sol, sağ, üst); hiçbiri yakın değilse serbest kal
    const barTop = b.y + r.y;
    const dists = [
      ['left', barX - wa.x],
      ['right', wa.x + wa.width - (barX + r.width)],
      ['top', barTop - wa.y]
    ].filter(([, v]) => v < SNAP_PX).sort((a, b2) => a[1] - b2[1]);
    const mode = dists.length ? dists[0][0] : 'float';
    settings.pos = {
      displayId: d.id, sig: sigOf(d), mode,
      xRatio: mode === 'top' ? clamp((barX + r.width / 2 - wa.x) / wa.width, 0, 1) : clamp((barX - wa.x) / wa.width, 0, 1),
      yRatio: clamp((barCY - wa.y) / wa.height, 0.04, 0.96)
    };
    saveSettings();
    applyLayout();
    rebuildTray();
  }

  function moveToDisplay(d, mode) {
    settings.pos = { displayId: d.id, sig: sigOf(d), mode, xRatio: 0.5, yRatio: 0.5 };
    saveSettings(); applyLayout(); rebuildTray();
  }

  // ---------- kref:// protokolü ----------
  function registerProtocol() {
    protocol.handle('kref', req => {
      try {
        const u = new URL(req.url);
        const rest = decodeURIComponent(u.pathname.slice(1));
        let file;
        const name = path.basename(rest);
        if (!IMG_RE.test(name)) return new Response('yok', { status: 404 });
        const dir = imgDirOf(name);
        if (!dir) return new Response('yok', { status: 404 });
        const orig = path.join(dir, name);
        if (u.host === 'img') file = orig;
        else if (u.host === 'thumb') file = makeThumb(name) || orig;   // eski resimler için ilk istekte üretilir
        else return new Response('yok', { status: 404 });
        return net.fetch(pathToFileURL(file).toString());
      } catch { return new Response('hata', { status: 500 }); }
    });
  }

  // ---------- resim görüntüleme pencereleri ----------
  let refSaveT = null;
  const refSnapshot = () => [...refWins].filter(w => !w.isDestroyed()).map(w => ({ src: w.refSrc, bounds: w.getBounds() }));
  function persistRefs() {
    if (quitting) return;
    clearTimeout(refSaveT);
    refSaveT = setTimeout(() => { settings.refs = refSnapshot(); saveSettings(); }, 400);
  }

  function openRef({ src, bounds }) {
    if (!/^kref:\/\/img\//.test(src || '')) return;
    const openWin = [...refWins].find(w => !w.isDestroyed() && w.refSrc === src);   // zaten açıksa ikinci kez açma, öne getir
    if (openWin) { openWin.show(); openWin.moveTop(); return; }
    let b = bounds, fresh = false;
    if (!b || !screen.getAllDisplays().some(d => {
      const a = d.workArea; return b.x < a.x + a.width && b.x + b.width > a.x && b.y < a.y + a.height && b.y + b.height > a.y;
    })) {
      const pt = screen.getCursorScreenPoint(), wa = screen.getDisplayNearestPoint(pt).workArea;
      b = { width: 480, height: 360, x: Math.round(wa.x + wa.width / 2 - 240), y: Math.round(wa.y + wa.height / 2 - 180) };
      fresh = true;
    }
    const w = new BrowserWindow({
      ...b, frame: false, backgroundColor: '#141010', alwaysOnTop: onTop(), skipTaskbar: true,
      resizable: true, minWidth: 160, minHeight: 120, minimizable: false, maximizable: false, fullscreenable: false,
      show: false, webPreferences: webPrefs
    });
    if (onTop()) w.setAlwaysOnTop(true, FLOAT_LEVEL);
    w.refSrc = src; w.refFresh = fresh;
    w.loadFile(path.join(__dirname, 'ref.html'));
    w.webContents.once('did-finish-load', () => w.webContents.send('ref:state', { src }));
    w.once('ready-to-show', () => w.show());
    w.on('moved', persistRefs);
    w.on('resized', persistRefs);
    w.on('closed', () => { refWins.delete(w); persistRefs(); rebuildTray(); });
    refWins.add(w);
    persistRefs(); rebuildTray();
  }

  const refOf = e => { const w = BrowserWindow.fromWebContents(e.sender); return w && refWins.has(w) ? w : null; };
  ipcMain.on('ref:natural', (e, nw, nh) => {
    const w = refOf(e); if (!w || !w.refFresh || !nw || !nh) return;
    w.refFresh = false;
    const b = w.getBounds(), wa = screen.getDisplayMatching(b).workArea;
    const s = Math.min(1, (wa.width * 0.5) / nw, (wa.height * 0.6) / nh);
    const width = Math.max(200, Math.round(nw * s)), height = Math.max(150, Math.round(nh * s));
    w.setBounds({ x: Math.round(b.x + b.width / 2 - width / 2), y: Math.round(b.y + b.height / 2 - height / 2), width, height });
  });
  ipcMain.on('ref:close', e => { const w = refOf(e); if (w) w.close(); });

  // ---------- veri yayını ----------
  function findNote(id) {
    for (const t of data.tabs) { const n = (t.notes || []).find(x => x.id === id); if (n) return { note: n, tab: t }; }
    return null;
  }
  // ekip panosundaki not (yapışkan not için)
  function findTeamNote(id, ui) {
    for (const t of (ui || company.uiState()).tabs) { const n = (t.notes || []).find(x => x.id === id); if (n) return { note: n, tab: t }; }
    return null;
  }
  const findIn = (space, id, ui) => (space === 'company' ? findTeamNote(id, ui) : findNote(id));
  // Veriyi dock'a ve açık yapışkan notlara gönder (değişikliği yapan pencere hariç).
  // Yapışkan not yalnızca kendi notu (ya da sekmesinin rengi/adı) değiştiyse alır: panelde yazarken
  // açık yapışkan notların hepsi her kayıtta yeniden çizilmesin.
  const stickySig = (noteId, space, ui) => {
    const f = findIn(space, noteId, ui);
    if (!f) return 'yok';
    const n = f.note;
    return JSON.stringify([n.text, n.bg || '', n.ink || '', n.font || '', n.size, n.images || [], f.tab.color, f.tab.name]);
  };
  function broadcast(exceptWc) {
    if (dock && !dock.isDestroyed() && dock.webContents !== exceptWc) dock.webContents.send('data:updated', data);
    for (const [noteId, w] of stickyWins) {
      if (!w || w.isDestroyed() || w.space === 'company') continue;   // ekip notları kendi verisini alır
      const sig = stickySig(noteId);
      if (w.webContents === exceptWc) { w.sentSig = sig; continue; }   // değişikliği bu pencere yaptı
      if (w.sentSig === sig) continue;
      w.sentSig = sig;
      w.webContents.send('data:updated', data);
    }
    for (const w of liveBoards()) if (w.space === 'personal' && w.webContents !== exceptWc) w.webContents.send('data:updated', data);
  }

  // ---------- yapışkan notlar ----------
  let stickySaveT = null;
  const stickySnapshot = () => [...stickyWins.entries()].filter(([, w]) => !w.isDestroyed())
    .map(([noteId, w]) => ({ noteId, bounds: w.getBounds(), ...(w.space === 'company' ? { space: 'company' } : {}) }))
    .concat([...waitingTeamStickies].map(([noteId, bounds]) => ({ noteId, bounds, space: 'company' })));   // pano gelince açılacaklar da kalsın
  function persistStickies() {
    if (quitting) return;
    clearTimeout(stickySaveT);
    stickySaveT = setTimeout(() => { settings.stickies = stickySnapshot(); saveSettings(); }, 400);
  }

  function openSticky(noteId, bounds, space) {
    space = space === 'company' ? 'company' : 'personal';
    const found = findIn(space, noteId);
    if (!found) {
      // ekip notu: açılışta pano henüz gelmemiş olabilir, gelince açılır
      if (space === 'company' && bounds) waitingTeamStickies.set(noteId, bounds);
      return;
    }
    const existing = stickyWins.get(noteId);
    if (existing && !existing.isDestroyed()) { existing.show(); existing.focus(); return; }
    let b = bounds;
    const visible = b && screen.getAllDisplays().some(d => {
      const a = d.workArea; return b.x < a.x + a.width && b.x + b.width > a.x && b.y < a.y + a.height && b.y + b.height > a.y;
    });
    if (!visible) {
      const pt = screen.getCursorScreenPoint(), wa = screen.getDisplayNearestPoint(pt).workArea;
      b = { width: 300, height: 300, x: Math.round(wa.x + wa.width / 2 - 150), y: Math.round(wa.y + wa.height / 2 - 150) };
    }
    const w = new BrowserWindow({
      ...b, frame: false, backgroundColor: /^#[0-9a-f]{6}$/i.test(found.tab.color || '') ? found.tab.color : '#D9BA7A', alwaysOnTop: onTop(), skipTaskbar: true,
      resizable: true, minWidth: 180, minHeight: 110, minimizable: false, maximizable: false, fullscreenable: false,
      show: false, webPreferences: webPrefs
    });
    if (onTop()) w.setAlwaysOnTop(true, FLOAT_LEVEL);
    w.loadFile(path.join(__dirname, 'sticky.html'));
    w.space = space;
    w.webContents.once('did-finish-load', () => {
      const d = space === 'company' ? company.uiState() : data;
      w.sentSig = stickySig(noteId, space, d);
      w.webContents.send('sticky:init', { noteId, data: d, space });
      if (space === 'company') { const l = company.activeLocks()[noteId]; w.webContents.send('sticky:lock', l ? l.name || 'Biri' : null); }
    });
    w.once('ready-to-show', () => w.showInactive());
    w.on('moved', persistStickies);
    w.on('resized', persistStickies);
    w.on('closed', () => { if (stickyWins.get(noteId) === w) stickyWins.delete(noteId); persistStickies(); });
    stickyWins.set(noteId, w);
    persistStickies();
  }

  // notu silinen yapışkan pencereleri kapat
  function closeOrphanStickies() {
    for (const [id, w] of stickyWins) if (w.space !== 'company' && !findNote(id) && !w.isDestroyed()) w.close();
  }

  // ---------- ekip notu yapışkan pencereleri ----------
  // Yazmaya başlayınca not kilitlenir (panelde olduğu gibi); kilit gelene kadar yazılanlar bekler,
  // başkası almışsa yazılanlar kaydedilmez ve pencere uyarır.
  const waitingTeamStickies = new Map();   // not id → konum (pano gelince açılacak)
  const teamEdits = new Map();             // not id → { lock: 'pending'|'ok'|'denied', text }
  function teamStickiesData(ui) {
    for (const [noteId, b] of [...waitingTeamStickies]) if (findTeamNote(noteId, ui)) { waitingTeamStickies.delete(noteId); openSticky(noteId, b, 'company'); }
    const ready = company.status === 'online';
    for (const [noteId, w] of stickyWins) {
      if (!w || w.isDestroyed() || w.space !== 'company') continue;
      if (!findTeamNote(noteId, ui)) { if (ready && ui.tabs.length) w.close(); continue; }   // not silindi
      const sig = stickySig(noteId, 'company', ui);
      if (w.sentSig === sig) continue;
      w.sentSig = sig;
      w.webContents.send('data:updated', ui);
    }
  }
  function teamStickiesLocks(locks) {
    for (const [noteId, w] of stickyWins) {
      if (!w || w.isDestroyed() || w.space !== 'company') continue;
      const l = (locks || {})[noteId];
      w.webContents.send('sticky:lock', l ? l.name || 'Biri' : null);
    }
  }
  function applyTeamText(noteId, text) {
    const ui = company.uiState();
    const f = findTeamNote(noteId, ui);
    if (!f || typeof text !== 'string' || f.note.text === text) return;
    f.note.text = text;
    company.saveUi(ui);
  }
  // kilit alınamadı: pencereyi uyar ve sunucudaki hâli yeniden gönder (yazılanlar geri alınsın)
  function teamDenied(w, noteId, by) {
    if (!w || w.isDestroyed()) return;
    w.webContents.send('sticky:denied', by || 'Biri');
    const ui = company.uiState();
    w.sentSig = stickySig(noteId, 'company', ui);
    w.webContents.send('data:updated', ui);
  }
  function stopTeamEdit(noteId) {
    const s = teamEdits.get(noteId);
    teamEdits.delete(noteId);
    if (s && s.lock === 'ok') setTimeout(() => company.unlock(noteId), 300);
  }
  ipcMain.on('sticky:editing', (e, noteId, on) => {
    const w = BrowserWindow.fromWebContents(e.sender);
    if (!w || w.space !== 'company' || typeof noteId !== 'string') return;
    if (on) {
      const s = { lock: 'pending', text: null };
      teamEdits.set(noteId, s);
      company.lock(noteId).then(r => {
        const ok = !!(r && r.ok);
        if (teamEdits.get(noteId) !== s) {   // bu arada yazmayı bitirdi
          if (ok) { if (s.text !== null) applyTeamText(noteId, s.text); setTimeout(() => company.unlock(noteId), 300); }
          else if (s.text !== null) teamDenied(w, noteId, r && r.by);
          return;
        }
        if (ok) { s.lock = 'ok'; if (s.text !== null) { applyTeamText(noteId, s.text); s.text = null; } }
        else { s.lock = 'denied'; teamDenied(w, noteId, (r && r.by) || (r && r.reason)); }
      }).catch(() => { s.lock = 'denied'; });
    } else stopTeamEdit(noteId);
  });
  function teamStickyUpdate(noteId, patch) {
    if (!patch || typeof patch.text !== 'string') return;
    const s = teamEdits.get(noteId);
    if (!s) { if (!company.activeLocks()[noteId]) applyTeamText(noteId, patch.text); return; }   // yazmadan işaretleme
    if (s.lock === 'ok') applyTeamText(noteId, patch.text);
    else if (s.lock === 'pending') s.text = patch.text;
  }

  ipcMain.on('sticky:open', (e, noteId, space) => openSticky(noteId, null, space));
  ipcMain.on('sticky:update', (e, noteId, patch) => {
    const sw = BrowserWindow.fromWebContents(e.sender);
    if (sw && sw.space === 'company') { teamStickyUpdate(noteId, patch); return; }
    const found = findNote(noteId);
    if (!found || !patch) return;
    const t = Date.now();
    mainChange(d => {
      for (const tab of d.tabs) {
        const n = (tab.notes || []).find(x => x.id === noteId);
        if (n) { if (typeof patch.text === 'string') n.text = patch.text; n.t = t; return; }
      }
    });
    scheduleSave();
    broadcast(e.sender);
  });
  ipcMain.on('sticky:close', e => { const w = BrowserWindow.fromWebContents(e.sender); if (w) w.close(); });

  // ---------- hatırlatıcılar ----------
  // Kişisel notta notun kendisinde (remind: zaman; Claude bağlantısı da kurabilir). Ekip notunda yalnızca bu
  // bilgisayarda saklanır: senin hatırlatıcın, ekibin değil. Vakti gelince Windows bildirimi; tıklayınca not açılır.
  const reminderPops = new Set();   // gösterilen bildirimler (tıklanana kadar silinip gitmesin)
  const teamRem = () => {
    if (!settings.teamReminders || typeof settings.teamReminders !== 'object' || Array.isArray(settings.teamReminders)) settings.teamReminders = {};
    return settings.teamReminders;
  };
  const firstLine = t => (String(t || '').split('\n').map(l => l.replace(/^\s*\[[ xX]\]\s?/, '').trim()).find(Boolean) || 'Not').slice(0, 80);
  function remindersFor(space) {
    const out = {};
    if (space === 'company') { for (const [id, r] of Object.entries(teamRem())) if (r && Number.isFinite(r.at)) out[id] = r.at; }
    else for (const t of data.tabs) for (const n of t.notes || []) if (Number.isFinite(n.remind)) out[n.id] = n.remind;
    return out;
  }
  function pushTeamReminders() { toDock('reminders', remindersFor('company')); }
  function setReminder(space, noteId, at) {
    at = Number.isFinite(at) && at > 0 ? Math.round(at) : null;
    if (space === 'company') {
      const m = teamRem(), f = findTeamNote(noteId);
      if (at) m[noteId] = { at, title: f ? firstLine(f.note.text) : ((m[noteId] && m[noteId].title) || ''), tab: f ? f.tab.name : ((m[noteId] && m[noteId].tab) || '') };
      else delete m[noteId];
      saveSettings();
      pushTeamReminders();
      return true;
    }
    if (!findNote(noteId)) return false;
    mainChange(d => {
      for (const t of d.tabs) { const n = (t.notes || []).find(x => x.id === noteId); if (n) { if (at) n.remind = at; else delete n.remind; return; } }
    });
    scheduleSave();
    broadcast(null);
    return true;
  }
  function revealNote(space, id) {
    if (hidden) setVisible(true);
    raiseDock();
    toDock('dock:reveal', { space, id });
  }
  // ---------- bildirim tercihleri ----------
  // Ekip (@bahsetme, sana gönderilen not) ve ikon (adım, revize, yazışma, dosya) bildirimleri ayrı ayrı kapatılır.
  // Hatırlatıcılar her zaman gelir (kendin kurdun); susturma ve oyun modu yalnız ekip ve ikon bildirimlerini durdurur.
  const NOTIFY_DEFAULTS = { team: true, mention: true, sticky: true, icons: true, iconSteps: true, iconRevise: true, iconChat: true, iconFiles: true, silent: false, gameMute: false, snoozeUntil: 0 };
  const NOTIFY_BOOLS = Object.keys(NOTIFY_DEFAULTS).filter(k => typeof NOTIFY_DEFAULTS[k] === 'boolean');
  const notifyPrefs = () => ({ ...NOTIFY_DEFAULTS, ...(settings.notify && typeof settings.notify === 'object' ? settings.notify : {}) });
  const snoozed = () => notifyPrefs().snoozeUntil > Date.now();
  // ekip / ikon bildirimi şimdi gösterilsin mi (group: 'team' | 'icons', kind: alt seçenek)
  function wantNotify(group, kind) {
    const p = notifyPrefs();
    if (!p[group] || (kind && !p[kind])) return false;
    if (p.snoozeUntil > Date.now()) return false;
    return !(p.gameMute && settings.gameMode);
  }
  let snoozeT = null;
  function setNotify(patch) {
    const cur = notifyPrefs(), v = patch && typeof patch === 'object' ? patch : {};
    for (const k of NOTIFY_BOOLS) if (typeof v[k] === 'boolean') cur[k] = v[k];
    if (v.snoozeUntil !== undefined) { const n = Number(v.snoozeUntil); cur.snoozeUntil = n > Date.now() ? Math.min(n, Date.now() + 7 * 864e5) : 0; }
    settings.notify = cur; saveSettings(); rebuildTray(); pushSettings();
    armSnooze();
  }
  // susturma bitince tepsi menüsü ve ayarlar tazelensin
  function armSnooze() {
    clearTimeout(snoozeT);
    const left = notifyPrefs().snoozeUntil - Date.now();
    if (left > 0) snoozeT = setTimeout(() => { rebuildTray(); pushSettings(); }, Math.min(left + 500, 2 ** 31 - 1));
  }
  const morningAt = (h = 9) => { const d = new Date(); if (d.getHours() >= h) d.setDate(d.getDate() + 1); d.setHours(h, 0, 0, 0); return d.getTime(); };
  const hhmm = t => new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  function openNotifySettings() {
    if (hidden) setVisible(true);
    raiseDock();
    toDock('dock:reveal', { settings: 'notify' });
  }
  // Windows bildirimi; tıklanınca onClick
  function popNotify(title, body, onClick) {
    try {
      if (Notification && (!Notification.isSupported || Notification.isSupported())) {
        const n = new Notification({ title, body, icon: path.join(ASSETS, 'icon.png'), silent: !!notifyPrefs().silent });
        reminderPops.add(n);
        n.on('click', () => { reminderPops.delete(n); if (onClick) onClick(); });
        n.on('close', () => reminderPops.delete(n));
        n.show();
        return true;
      }
    } catch (e) { console.error('Bildirim gösterilemedi:', e); }
    return false;
  }
  function notifyReminder(x) {
    const shown = popNotify('⏰ ' + x.title, (x.tab ? x.tab + ' · ' : '') + 'Hatırlatıcı', () => revealNote(x.space, x.id));
    dockToast('⏰ Hatırlatıcı: ' + x.title + (shown ? '' : ' (' + (x.tab || 'not') + ')'));
  }
  // ekipten gelen: @bahsetme ya da ekrana gönderilen not
  function handleInbox(m) {
    if (!m || typeof m.note !== 'string') return;
    const f = findTeamNote(m.note);
    const from = String(m.from || 'Biri').slice(0, 40);
    const title = m.type === 'sticky' ? `📌 ${from} sana bir not gönderdi` : `@ ${from} senden bahsetti`;
    const body = (f ? firstLine(f.note.text) : (m.preview || 'Ekip notu')) + (f ? ' · ' + f.tab.name : '');
    const kind = m.type === 'sticky' ? 'sticky' : 'mention';
    if (!wantNotify('team', kind)) return;   // kapalı ya da susturulmuş: not ekrana açılmaz, bildirim gelmez
    if (m.type === 'sticky' && !settings.gameMode) openSticky(m.note, null, 'company');   // oyun modunda ekrana açılmaz
    popNotify(title, body, () => revealNote('company', m.note));
    dockToast(title + ': ' + body);
  }
  function checkReminders() {
    const now = Date.now(), due = [];
    for (const t of data.tabs) for (const n of t.notes || []) {
      if (Number.isFinite(n.remind) && n.remind <= now) due.push({ space: 'personal', id: n.id, title: firstLine(n.text), tab: t.name });
    }
    const m = teamRem();
    for (const [id, r] of Object.entries(m)) {
      if (!r || !Number.isFinite(r.at) || r.at > now) continue;
      const f = findTeamNote(id);
      due.push({ space: 'company', id, title: f ? firstLine(f.note.text) : (r.title || 'Ekip notu'), tab: f ? f.tab.name : (r.tab || '') });
    }
    if (!due.length) return;
    // önce kaldır (bir kez çalsın), sonra bildir
    const mine = new Set(due.filter(x => x.space === 'personal').map(x => x.id));
    if (mine.size) {
      mainChange(d => { for (const t of d.tabs) for (const n of t.notes || []) if (mine.has(n.id)) delete n.remind; });
      scheduleSave();
      broadcast(null);
    }
    if (due.some(x => x.space === 'company')) { for (const x of due) if (x.space === 'company') delete m[x.id]; saveSettings(); pushTeamReminders(); }
    due.slice(0, 5).forEach(notifyReminder);
    if (due.length > 5) dockToast(`${due.length - 5} hatırlatıcı daha vardı`);
  }
  ipcMain.on('reminder:set', (e, space, noteId, at) => { if (typeof noteId === 'string') setReminder(space === 'company' ? 'company' : 'personal', noteId, at); });
  ipcMain.handle('reminders:get', () => remindersFor('company'));

  // ---------- ikonlar: sanatçıyla çalışma (ekip verisi) ----------
  // Sanatçı final dosyaları yükler; dosyalar seçilen klasöre (Google Drive klasörü de olabilir) kendiliğinden kaydedilir.
  const ICON_FILE_MAX = 10 * 1024 * 1024;
  const iconFilesDir = () => path.join(userDir, 'icon-files');
  const safeFile = v => String(v || '').replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 80) || 'ikon';
  const newId = () => Date.now().toString(36) + crypto.randomBytes(4).toString('hex');
  const localIconFile = (fid, name) => path.join(iconFilesDir(), fid + path.extname(name || '').toLowerCase());
  async function iconFileBuffer(f) {
    const local = localIconFile(f.id, f.name);
    if (fs.existsSync(local)) return fs.readFileSync(local);
    const buf = await company.getFile(f.id);
    if (buf) { fs.mkdirSync(iconFilesDir(), { recursive: true }); fs.writeFileSync(local, buf); }
    return buf;
  }
  async function uploadIconFile(iconId, buf, name, type) {
    if (!company.canImages()) return { error: 'Ekibe bağlı değilsin' };
    if (!buf || !buf.length) return { error: 'Dosya boş' };
    if (buf.length > ICON_FILE_MAX) return { error: `Dosya çok büyük (en fazla 10 MB). Büyük dosyalar için detaydaki Drive linki alanını kullan.` };
    const ic = company.iconsState().find(x => x.id === iconId);
    if (!ic) return { error: 'İkon bulunamadı' };
    const fid = newId();
    const ext = path.extname(name || '').slice(1).toLowerCase();
    let img = '';
    if (/^(png|jpe?g|webp|gif|bmp)$/.test(ext)) { const r = await addTeamImage(buf, ext).catch(() => null); if (r && r.name) img = r.name; }   // önizleme
    fs.mkdirSync(iconFilesDir(), { recursive: true });
    fs.writeFileSync(localIconFile(fid, name), buf);
    const ok = await company.putFile(fid, buf, type || '', name);
    if (!ok) return { error: 'Dosya gönderilemedi (bağlantı yok olabilir). Tekrar dene.' };
    const v = ic.files.length ? Math.max(...ic.files.map(f => f.v)) + 1 : 1;
    company.iconFileMeta(iconId, fid, { name: safeFile(name), v, size: buf.length, type: String(type || ''), ...(img ? { img } : {}) });
    return { ok: true, id: fid, v };
  }
  // seçilen klasöre: <klasör>\<grup>\<satır>_v2.png
  let iconExportT = null, iconExportBusy = false;
  function exportIconsSoon() { clearTimeout(iconExportT); iconExportT = setTimeout(exportIcons, 2500); }
  async function exportIcons() {
    const dir = settings.iconFolder;
    if (iconExportBusy || !dir || !company.canImages()) return;
    if (!fs.existsSync(dir)) { toDock('icons:folder', { folder: dir, missing: true }); return; }
    iconExportBusy = true;
    let n = 0;
    try {
      const done = settings.iconExported && typeof settings.iconExported === 'object' ? settings.iconExported : (settings.iconExported = {});
      for (const ic of company.iconsState()) for (const f of ic.files) {
        if (done[f.id]) continue;
        const buf = await iconFileBuffer(f);
        if (!buf) continue;
        const ext = path.extname(f.name) || '';
        const target = path.join(dir, safeFile(ic.group), `${safeFile(ic.row || ic.name || ic.id)}_v${f.v}${ext}`);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, buf);
        done[f.id] = path.relative(dir, target);
        n++;
      }
      if (n) saveSettings();
    } catch (e) { console.error('İkon dosyaları kaydedilemedi:', e); }
    finally { iconExportBusy = false; }
    if (n) toDock('icons:folder', { folder: dir, saved: n });
  }
  setInterval(() => { exportIcons(); purgeIconFiles(); }, 5 * 60e3);   // ayrıca düzenli aralıklarla
  // ---------- final dosya silme ----------
  // Kaydı herkesten hemen kalkar; baytlar "Geri al" süresi geçince ekip deposundan silinir.
  // Bekleyen silmeler ayarlarda durur: uygulama bu arada kapansa da sonraki açılışta tamamlanır.
  const ICON_PURGE_MS = Number(process.env.KN_ICON_PURGE_MS) || 20000;
  let iconPurgeT = null, iconPurgeBusy = false;
  // kalıcı silinen ikonun dosyaları: baytlar aynı bekleyen silme listesinden silinir (bağlantı yoksa sonra)
  function queueFileBytes(icon, fids) {
    if (!fids || !fids.length) return;
    const trash = settings.iconFileTrash && typeof settings.iconFileTrash === 'object' ? settings.iconFileTrash : (settings.iconFileTrash = {});
    for (const fid of fids) trash[fid] = { icon, at: 0 };
    saveSettings();
    purgeIconFilesSoon(500);
  }
  // çöpte 30 günü dolan ikonlar kalıcı silinir (ekipte açık olan herhangi bir bilgisayar yapar; saatte bir bakılır)
  let iconTrashCheckedAt = 0;
  const ICON_TRASH_CHECK_MS = process.env.KN_ICON_TRASH_CHECK_MS !== undefined ? Number(process.env.KN_ICON_TRASH_CHECK_MS) : 3600e3;
  function purgeOldIconTrash() {
    if (Date.now() - iconTrashCheckedAt < ICON_TRASH_CHECK_MS || !company.canImages()) return;
    iconTrashCheckedAt = Date.now();
    for (const id of company.iconTrashExpired(30)) queueFileBytes(id, company.iconPurge(id));
  }
  function purgeIconFilesSoon(ms = ICON_PURGE_MS + 500) { clearTimeout(iconPurgeT); iconPurgeT = setTimeout(purgeIconFiles, ms); }
  async function purgeIconFiles() {
    const trash = settings.iconFileTrash;
    if (iconPurgeBusy || !trash || typeof trash !== 'object' || !Object.keys(trash).length || !company.canImages()) return;
    iconPurgeBusy = true;
    let changed = false, left = false;
    try {
      const live = new Set(company.iconsState().flatMap(ic => ic.files.map(f => f.id)));
      for (const [fid, en] of Object.entries(trash)) {
        if (!en || typeof en !== 'object' || live.has(fid)) { delete trash[fid]; changed = true; continue; }   // bozuk ya da geri alınmış
        if (Date.now() - (Number(en.at) || 0) < ICON_PURGE_MS) { left = true; continue; }
        if (await company.deleteFile(fid)) { delete trash[fid]; changed = true; }
        else left = true;   // bağlantı yok: sonra yine dene
      }
    } catch (e) { console.error('İkon dosyası silinemedi:', e); left = true; }
    finally { iconPurgeBusy = false; }
    if (changed) saveSettings();
    if (left) purgeIconFilesSoon(Math.min(ICON_PURGE_MS, 60e3));
  }
  // Silinen sürümün yerel kopyası ve kayıt klasöründeki kopyası (her bilgisayarda): klasördeki dosya değişmediyse
  // Geri Dönüşüm Kutusu'na gider (Google Drive klasörüyse Drive çöpüne de düşer). Yalnız ikonu duran ama dosya kaydı
  // kalkan sürümler sayılır; ekip değişince ya da veri gelmediyse hiçbir dosyaya dokunulmaz.
  const ICON_GONE_MS = Number(process.env.KN_ICON_GONE_MS) || 60000;
  let fileSeen = null, goneT = null;
  const fileGone = new Map();
  function trackIconFiles(list) {
    const now = new Map(), icons = new Set();
    for (const ic of list) { icons.add(ic.id); for (const f of ic.files) now.set(f.id, { icon: ic.id, size: f.size, name: f.name }); }
    if (fileSeen) for (const [fid, o] of fileSeen) if (!now.has(fid) && icons.has(o.icon) && !fileGone.has(fid)) fileGone.set(fid, { ...o, at: Date.now() });
    for (const fid of [...fileGone.keys()]) if (now.has(fid)) fileGone.delete(fid);   // geri alındı
    fileSeen = now;
    if (fileGone.size && !goneT) goneT = setTimeout(sweepGoneFiles, ICON_GONE_MS + 200);
  }
  function sweepGoneFiles() {
    goneT = null;
    const done = settings.iconExported && typeof settings.iconExported === 'object' ? settings.iconExported : {};
    const dir = settings.iconFolder;
    let changed = false, left = false;
    for (const [fid, o] of [...fileGone]) {
      if (Date.now() - o.at < ICON_GONE_MS) { left = true; continue; }
      fileGone.delete(fid);
      const local = localIconFile(fid, o.name);
      let mine = null; try { mine = fs.readFileSync(local); } catch {}
      try { fs.unlinkSync(local); } catch {}
      const rel = done[fid];
      if (rel === undefined) continue;
      delete done[fid]; changed = true;
      if (!dir || typeof rel !== 'string' || Object.values(done).includes(rel)) continue;   // aynı adı yeni sürüm aldıysa dokunma
      const root = path.resolve(dir), p = path.resolve(root, rel);
      if (!p.startsWith(root + path.sep)) continue;
      try {
        const stt = fs.statSync(p);
        if (!stt.isFile() || stt.size !== o.size) continue;   // elle değiştirilmiş: dokunma
        if (mine && !fs.readFileSync(p).equals(mine)) continue;
        shell.trashItem(p).catch(() => {});
      } catch {}
    }
    if (changed) saveSettings();
    if (left) goneT = setTimeout(sweepGoneFiles, ICON_GONE_MS);
  }
  // başkasından gelen yeni mesaj / dosya: Windows bildirimi
  function iconActivity(list) {
    const uid = company.auth && company.auth.uid;
    if (!uid) return;
    // ben: bu cihaz ya da aynı adla bağlı öbür cihazım (ör. telefon)
    const nn = s => String(s || '').toLocaleLowerCase('tr').replace(/ı/g, 'i').trim();
    const myName = nn(company.auth.name);
    const fromMe = (by, byUid) => byUid === uid || (!!myName && nn(by) === myName);
    if (!Number.isFinite(settings.iconNotifyAt)) { settings.iconNotifyAt = Date.now(); saveSettings(); return; }
    let mark = settings.iconNotifyAt, shown = 0, extra = 0;
    // kapalı türler gösterilmez ama işaret ilerler (sonra açınca eskiler birden gelmesin)
    const pop = (kind, ...a) => { if (!wantNotify('icons', kind)) return; if (shown++ < 3) popNotify(...a); else extra++; };
    for (const ic of list) {
      const title = ic.nameTr || ic.name || ic.row || 'İkon';
      for (const [k, r] of Object.entries(ic.stepBy || {})) if (r.at > settings.iconNotifyAt && r.byUid && !fromMe(r.by, r.byUid)) { mark = Math.max(mark, r.at); pop(k === 'revise' ? 'iconRevise' : 'iconSteps', `${STEP_EMOJI[k] || '✓'} ${title}: ${STEP_NAMES[k] || k}`, k === 'revise' ? `${r.by} revize istedi · ne değişecek, Yazışma’da` : `${r.by} işaretledi`, () => revealIcon(ic.id)); }
      for (const m of ic.chat) if (m.at > settings.iconNotifyAt && !fromMe(m.by, m.byUid)) { mark = Math.max(mark, m.at); pop('iconChat', `💬 ${m.by}: ${title}`, m.text || (m.images.length ? 'Resim gönderdi' : ''), () => revealIcon(ic.id)); }
      for (const f of ic.files) if (f.at > settings.iconNotifyAt && f.byUid && !fromMe(f.by, f.byUid)) { mark = Math.max(mark, f.at); pop('iconFiles', `📥 ${f.by} yeni dosya yükledi`, `${title} · v${f.v} · ${f.name}`, () => revealIcon(ic.id)); }
    }
    if (extra) popNotify(`İkonlarda ${extra} yenilik daha`, 'Hepsi İkon › Bildirimler’de', () => { if (hidden) setVisible(true); raiseDock(); toDock('icons:reveal', ':feed'); });
    if (mark !== settings.iconNotifyAt) { settings.iconNotifyAt = mark; saveSettings(); }
  }
  const STEP_NAMES = { ref: 'Referans iletildi', started: 'Başlandı', drawn: 'Çizildi', painted: 'Boyandı', ingame: 'Oyuna eklendi', revise: 'Revize geldi' };
  const STEP_EMOJI = { ref: '📎', started: '✏️', drawn: '🖊️', painted: '🎨', ingame: '🎮', revise: '🔁' };
  function revealIcon(id) { if (hidden) setVisible(true); raiseDock(); toDock('icons:reveal', id); }

  ipcMain.handle('icons:get', () => company.iconsState());
  ipcMain.on('icons:patch', (e, id, fields) => company.iconPatch(id, fields));
  ipcMain.on('icons:groupColor', (e, name, color) => company.iconGroupColor(name, color));
  ipcMain.handle('icons:create', (e, fields) => { const id = newId(); return company.iconPatch(id, { group: 'Interactables', ...(fields || {}) }, { create: true }) ? id : null; });
  // silmek çöp kutusuna taşır; oradan geri getirilir ya da kalıcı silinir (dosya baytları da)
  ipcMain.on('icons:delete', (e, id) => company.iconDelete(id));
  ipcMain.handle('icons:trash', () => company.iconTrashState());
  ipcMain.handle('icons:restore', (e, id) => (company.iconRestore(id) ? { ok: true } : { error: 'Geri getirilemedi' }));
  ipcMain.handle('icons:purge', (e, ids) => {
    let n = 0;
    for (const id of Array.isArray(ids) ? ids.slice(0, 2000) : [ids]) { const fids = company.iconPurge(id); if (fids) { n++; queueFileBytes(id, fids); } }
    return n ? { ok: true, n } : { error: 'Bulunamadı' };
  });
  ipcMain.on('icons:chat', (e, id, text, images) => company.iconChatAdd(id, text, images));
  ipcMain.on('icons:chatDelete', (e, id, mid) => company.iconChatDelete(id, mid));
  ipcMain.on('icons:chatRestore', (e, id, m) => company.iconChatRestore(id, m));
  ipcMain.handle('icons:upload', async (e, id, bytes, name, type) => {
    try { return await uploadIconFile(id, Buffer.from(bytes), String(name || 'dosya'), type); }
    catch (err) { console.error(err); return { error: 'Dosya yüklenemedi' }; }
  });
  ipcMain.handle('icons:pickUpload', async (e, id) => {
    const w = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showOpenDialog(w, { title: 'İkon dosyası yükle', properties: ['openFile', 'multiSelections'] });
    if (r.canceled) return null;
    const out = [];
    for (const f of r.filePaths) {
      try { out.push(await uploadIconFile(id, fs.readFileSync(f), path.basename(f), '')); } catch { out.push({ error: 'Dosya okunamadı: ' + path.basename(f) }); }
    }
    return out;
  });
  ipcMain.handle('icons:fileDelete', (e, id, fid) => {
    const f = company.iconFileDelete(id, fid);
    if (!f) return { error: 'Dosya bulunamadı' };
    const trash = settings.iconFileTrash && typeof settings.iconFileTrash === 'object' ? settings.iconFileTrash : (settings.iconFileTrash = {});
    trash[fid] = { icon: id, at: Date.now(), meta: f };
    saveSettings();
    purgeIconFilesSoon();
    return { ok: true, v: f.v, name: f.name };
  });
  ipcMain.handle('icons:fileRestore', (e, id, fid) => {
    const trash = settings.iconFileTrash || {}, en = trash[fid];
    if (!en || en.icon !== id || !en.meta) return { error: 'Artık geri alınamıyor' };
    if (!company.iconFileRestore(id, en.meta)) return { error: 'Geri alınamadı (ikon silinmiş olabilir)' };
    delete trash[fid]; saveSettings();
    return { ok: true };
  });
  ipcMain.handle('icons:openFile', async (e, id, fid) => {
    const ic = company.iconsState().find(x => x.id === id), f = ic && ic.files.find(x => x.id === fid);
    if (!f) return { error: 'Dosya bulunamadı' };
    const buf = await iconFileBuffer(f);
    if (!buf) return { error: 'Dosya indirilemedi (bağlantı yok olabilir)' };
    const err = await shell.openPath(localIconFile(f.id, f.name));
    return err ? { error: err } : { ok: true };
  });
  ipcMain.handle('icons:folder', () => ({ folder: settings.iconFolder || '', missing: !!(settings.iconFolder && !fs.existsSync(settings.iconFolder)) }));
  ipcMain.handle('icons:pickFolder', async e => {
    const w = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showOpenDialog(w, { title: 'İkon dosyaları hangi klasöre kaydedilsin?', properties: ['openDirectory', 'createDirectory'], defaultPath: settings.iconFolder || undefined });
    if (r.canceled || !r.filePaths[0]) return null;
    settings.iconFolder = r.filePaths[0];
    settings.iconExported = {};   // yeni klasöre hepsi yeniden
    saveSettings();
    exportIcons();
    return { folder: settings.iconFolder };
  });
  ipcMain.on('icons:openFolder', () => { if (settings.iconFolder) shell.openPath(settings.iconFolder); });
  // Sheet'ten hazırlanmış içe aktarma dosyası (.json): satırlar ve küçültülmüş resimler
  ipcMain.handle('icons:import', async e => {
    if (!company.canImages()) return { error: 'Ekibe bağlı değilsin' };
    const w = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showOpenDialog(w, { title: 'İkon listesini içe aktar', filters: [{ name: 'NomadApp ikon listesi', extensions: ['json'] }], properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return null;
    let data;
    try { data = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8')); } catch { return { error: 'Dosya okunamadı' }; }
    if (!data || data.kind !== 'sidenote-icons' || !Array.isArray(data.icons)) return { error: 'Bu bir NomadApp ikon listesi değil' };
    const have = new Set(company.iconsState().map(x => x.group + '/' + x.row));
    let added = 0, skipped = 0;
    for (const [i, it] of data.icons.entries()) {
      if (!it || !it.row || have.has((it.group || '') + '/' + it.row)) { skipped++; continue; }
      const img = async v => { if (!v || !v.data) return ''; const res = await addTeamImage(Buffer.from(v.data, 'base64'), v.ext || 'png').catch(() => null); return res && res.name ? res.name : ''; };
      const fields = {
        group: it.group, row: it.row, name: it.name, nameTr: it.nameTr, asset: it.asset, desc: it.desc, note: it.note,
        sheetState: it.sheetState, driveLink: it.driveLink, ord: i + 1,
        steps: Object.fromEntries(['ref', 'started', 'drawn', 'painted', 'ingame'].map(k => [k, !!(it.steps && it.steps[k])])),
        preview: await img(it.preview), shot: await img(it.shot)
      };
      company.iconPatch(newId(), fields, { quiet: true, create: true });
      added++;
      if (i % 10 === 9) toDock('icons:progress', { done: i + 1, total: data.icons.length });
    }
    return { added, skipped };
  });

  // Klasördeki görselleri adlarına göre ikonların referanslarına ekler: T_Cabinet_A1.png → satırı "Cabinet" olan ikon.
  // Aynı görsel ikinci kez eklenmez (görsel adı içerikten üretilir). Klasör adı bir grupsa önce o gruba bakılır.
  const normKey = s => String(s || '').toLocaleLowerCase('en').replace(/[^a-z0-9]/g, '');
  function matchRefIcon(file, icons, prefGroup) {
    const base = normKey(path.basename(file, path.extname(file)).replace(/^t_/i, ''));
    if (!base) return null;
    let best = null, bestLen = 0, bestPref = false;
    for (const ic of icons) {
      for (const k of [ic.row, ic.name]) {
        const key = normKey(k);
        if (!key || !base.startsWith(key)) continue;
        const pref = !!prefGroup && ic.group === prefGroup;
        if (key.length > bestLen || (key.length === bestLen && pref && !bestPref)) { best = ic; bestLen = key.length; bestPref = pref; }
      }
    }
    return best;
  }
  ipcMain.handle('icons:refFolder', async (e, group) => {
    if (!company.canImages()) return { error: 'Ekibe bağlı değilsin' };
    const w = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showOpenDialog(w, { title: 'Referans görsellerin klasörünü seç (ör. T_Cabinet_A1.png → Cabinet)', defaultPath: settings.iconRefFolder || undefined, properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    const dir = r.filePaths[0];
    settings.iconRefFolder = dir; saveSettings();
    return importRefFolder(dir, group);
  });
  async function importRefFolder(dir, group) {
    let files;
    try { files = fs.readdirSync(dir).filter(f => /\.(png|jpe?g|webp)$/i.test(f)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })); } catch { return { error: 'Klasör okunamadı' }; }
    const all = company.iconsState();
    const folderGroup = all.some(ic => ic.group === path.basename(dir)) ? path.basename(dir) : '';
    const pool = group && group !== 'all' ? all.filter(ic => ic.group === group) : all;
    const add = new Map(), unmatched = [];
    let added = 0, dup = 0, failed = 0;
    for (const f of files) {
      const ic = matchRefIcon(f, pool, folderGroup);
      if (!ic) { unmatched.push(f); continue; }
      let buf; try { buf = fs.readFileSync(path.join(dir, f)); } catch { failed++; continue; }
      const res = await addTeamImage(buf, path.extname(f).slice(1).toLowerCase()).catch(() => null);
      if (!res || !res.name) { failed++; continue; }
      const refs = add.get(ic.id) || [...ic.refs];
      if (refs.includes(res.name) || ic.preview === res.name) { dup++; continue; }
      refs.push(res.name); add.set(ic.id, refs); added++;
    }
    for (const [id, refs] of add) company.iconPatch(id, { refs });
    return { added, dup, failed, icons: add.size, unmatched };
  }

  // ---------- pano: bir sekmenin notları üç sütunda (Yapılacak / Yapılıyor / Bitti) ----------
  // Normal bir pencere: görev çubuğunda görünür, istenen monitöre taşınır, büyütülür.
  // Pano değişikliği önce kendi kopyasında gösterir ve sıra numarasıyla (seq) gönderir; ana süreç uygulayınca
  // gönderdiği veride "ack" olarak bildirir. Böylece arada gelen eski veri panonun yaptığını geri almaz.
  const boardWins = new Set();
  let boardSaveT = null;
  const liveBoards = () => [...boardWins].filter(w => !w.isDestroyed());
  const boardOf = e => { const w = BrowserWindow.fromWebContents(e.sender); return w && w.isBoard && !w.isDestroyed() ? w : null; };
  const boardSnapshot = () => liveBoards().map(w => ({
    space: w.space, tabId: w.tabId, bounds: w.getNormalBounds ? w.getNormalBounds() : w.getBounds(),
    ...(w.isMaximized() ? { maximized: true } : {})
  }));
  function persistBoards() {
    if (quitting) return;
    clearTimeout(boardSaveT);
    boardSaveT = setTimeout(() => {
      const snap = boardSnapshot();
      settings.boards = snap;
      if (snap.length) settings.boardLast = snap[snap.length - 1].bounds;   // yeni pano son kullanılan yerde açılsın
      saveSettings();
    }, 400);
  }
  function themeIsDark() {
    const t = normTheme(settings.theme);
    if (t === 'light') return false;
    if (t === 'system') return !(nativeTheme && nativeTheme.shouldUseDarkColors === false);
    return true;   // gece; özel temada pano açılınca kendi rengini bildirir
  }
  const BOARD_BAR = 44;
  function openBoard(space, tabId, bounds, opts = {}) {
    space = space === 'company' || space === 'icons' ? space : 'personal';
    if (typeof tabId !== 'string' || !tabId) return null;
    const open = liveBoards().find(w => w.space === space && w.tabId === tabId);
    if (open) { if (open.isMinimized()) open.restore(); open.show(); open.focus(); return open; }
    let b = bounds || settings.boardLast || null;
    if (b && !bounds && liveBoards().length) b = { ...b, x: b.x + 28, y: b.y + 28 };   // açık panonun tam üstüne binmesin
    const visible = b && [b.x, b.y, b.width, b.height].every(Number.isFinite) && screen.getAllDisplays().some(d => {
      const a = d.workArea; return b.x < a.x + a.width - 60 && b.x + b.width > a.x + 60 && b.y < a.y + a.height - 40 && b.y + 40 > a.y;
    });
    if (!visible) {
      const pt = screen.getCursorScreenPoint(), wa = screen.getDisplayNearestPoint(pt).workArea;
      const width = Math.min(1180, wa.width - 60), height = Math.min(780, wa.height - 60);
      b = { x: Math.round(wa.x + (wa.width - width) / 2), y: Math.round(wa.y + (wa.height - height) / 2), width, height };
    }
    const dark = themeIsDark();
    const w = new BrowserWindow({
      x: Math.round(b.x), y: Math.round(b.y), width: Math.max(560, Math.round(b.width)), height: Math.max(380, Math.round(b.height)),
      minWidth: 560, minHeight: 380, title: 'Pano', show: false, autoHideMenuBar: true,
      backgroundColor: dark ? '#1E222B' : '#F8F5EF',
      // kendi başlık çubuğu; küçült / büyüt / kapat Windows'un kendi düğmeleri (yaslama menüsü de çalışır)
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: dark ? '#191C23' : '#F1ECE3', symbolColor: dark ? '#DCE1E8' : '#2B2925', height: BOARD_BAR },
      icon: path.join(ASSETS, 'icon.png'), webPreferences: webPrefs
    });
    w.isBoard = true; w.space = space; w.tabId = tabId; w.teamLocks = new Set();
    boardWins.add(w);
    w.loadFile(path.join(__dirname, 'dock.html'), { query: { board: '1', space, tab: tabId } });
    w.once('ready-to-show', () => {
      if (opts.maximized) w.maximize();
      if (opts.inactive) w.showInactive(); else { w.show(); w.focus(); }
    });
    w.lastBounds = { ...w.getBounds() };
    const moved = () => { try { w.lastBounds = w.getNormalBounds ? w.getNormalBounds() : w.getBounds(); } catch {} persistBoards(); };
    for (const ev of ['moved', 'resized', 'maximize', 'unmaximize']) w.on(ev, moved);
    w.on('closed', () => {
      boardWins.delete(w);
      if (w.lastBounds) settings.boardLast = w.lastBounds;   // yeniden açınca aynı yerde
      for (const id of w.teamLocks) company.unlock(id);   // yazarken kapatıldı: kilidi bırak
      persistBoards();
    });
    persistBoards();
    return w;
  }

  // Pano penceresi panelin kendisidir (dock.html?board=1). Kişisel notlarda bütün hâlini değil,
  // yalnızca kendisinde değişenleri gönderir: panelin o an yaptığı başka bir değişikliği ezmesin.
  const SYNC_KEYS = new Set(['text', 'pinned', 't', 'done', 'col', 'ord', 'pos', 'size', 'font', 'bg', 'ink', 'images', 'remind', 'urgent', 'who', 'due']);
  function syncNote(src) {
    const n = { id: String(src.id) };
    for (const [k, v] of Object.entries(src)) if (SYNC_KEYS.has(k)) n[k] = v;
    if (typeof n.text !== 'string') n.text = '';
    return n;
  }
  // çöp kutusu (kişisel): silinen not 30 gün data.trash'te durur
  function toTrash(d, note, tab) {
    d.trash = (Array.isArray(d.trash) ? d.trash : []).filter(e => e && e.id !== note.id);
    d.trash.unshift({ ...note, tab: tab.id, tabName: tab.name, at: Date.now() });
  }
  function applyBoardSync(d, ops) {
    for (const op of ops) {
      if (Array.isArray(op.templates)) {   // şablonlar (kişisel)
        d.templates = op.templates.filter(t => t && typeof t.id === 'string' && typeof t.text === 'string').slice(0, 200)
          .map(t => ({ id: t.id, name: String(t.name || 'Şablon').slice(0, 40), text: t.text.slice(0, 20000), ...['font', 'bg', 'ink'].reduce((o, k) => (typeof t[k] === 'string' ? { ...o, [k]: t[k] } : o), {}) }));
        continue;
      }
      if (!op.id && typeof op.tab === 'string') {   // sekme adı / rengi
        const t = d.tabs.find(x => x.id === op.tab);
        if (t) { if (typeof op.name === 'string' && op.name.trim()) t.name = op.name.slice(0, 40); if (typeof op.color === 'string') t.color = op.color.slice(0, 16); }
        continue;
      }
      let cur = null;
      for (const t of d.tabs) { const i = (t.notes || []).findIndex(n => n.id === op.id); if (i >= 0) { cur = { t, i }; break; } }
      if (op.add) {
        if (cur || !op.note || typeof op.note !== 'object') continue;
        const t = d.tabs.find(x => x.id === op.tab);
        if (t) (t.notes = t.notes || []).push(syncNote({ ...op.note, id: op.id }));
        continue;
      }
      if (!cur) continue;
      if (op.del) {
        const [gone] = cur.t.notes.splice(cur.i, 1);
        // içi dolu not çöp kutusuna (boş bırakılan yeni kart değil)
        if (gone && (String(gone.text || '').trim() || (gone.images || []).length)) toTrash(d, gone, cur.t);
        continue;
      }
      const n = cur.t.notes[cur.i];
      if (op.set && typeof op.set === 'object') for (const [k, v] of Object.entries(op.set)) if (SYNC_KEYS.has(k)) n[k] = v;
      if (Array.isArray(op.unset)) for (const k of op.unset) if (SYNC_KEYS.has(k)) delete n[k];
      if (typeof op.moveTo === 'string' && op.moveTo !== cur.t.id) {
        const to = d.tabs.find(x => x.id === op.moveTo);
        if (to) { cur.t.notes.splice(cur.i, 1); (to.notes = to.notes || []).push(n); }
      }
    }
  }

  ipcMain.on('board:open', (e, space, tabId) => openBoard(space, tabId));
  ipcMain.on('board:show', (e, tabId) => {
    const w = boardOf(e); if (!w || typeof tabId !== 'string') return;
    const other = liveBoards().find(x => x !== w && x.space === w.space && x.tabId === tabId);
    if (other) { if (other.isMinimized()) other.restore(); other.show(); other.focus(); return; }
    w.tabId = tabId;
    persistBoards();
  });
  ipcMain.on('board:sync', (e, ops) => {
    const w = boardOf(e); if (!w || w.space !== 'personal' || !Array.isArray(ops)) return;
    ops = ops.filter(o => o && typeof o === 'object' && (typeof o.id === 'string' ? o.id.length <= 64 : typeof o.tab === 'string' || Array.isArray(o.templates))).slice(0, 2000);
    if (!ops.length) return;
    try { mainChange(d => applyBoardSync(d, ops)); }
    catch (err) { console.error('Pano değişikliği uygulanamadı:', err); return; }
    scheduleSave();
    broadcast(e.sender);
    closeOrphanStickies();
  });
  ipcMain.on('board:chrome', (e, c) => {
    const w = boardOf(e) || (dock && !dock.isDestroyed() && dock.isApp && e.sender === dock.webContents ? dock : null);
    if (!w || !c) return;
    const ok = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
    if (!ok(c.color) || !ok(c.symbol)) return;
    try { w.setTitleBarOverlay({ color: c.color, symbolColor: c.symbol, height: w.isApp ? APP_BAR : BOARD_BAR }); } catch {}
    if (ok(c.bg)) try { w.setBackgroundColor(c.bg); } catch {}
  });

  // ---------- pano ve linkler ----------
  ipcMain.handle('clip:write', async (e, text) => {
    try { await clipboard.writeText(String(text ?? '')); return true; }
    catch (err) { console.error('Panoya yazılamadı:', err); return false; }
  });
  ipcMain.on('link:open', (e, url) => {
    if (/^https?:\/\//i.test(String(url))) shell.openExternal(url);
  });

  // ---------- Claude bağlantısı (yerel kontrol sunucusu) ----------
  // MCP sunucusu (mcp/server.js) uygulama açıkken notları bu bağlantı üzerinden okur/değiştirir.
  // Sadece 127.0.0.1'i dinler ve her istekte rastgele bir anahtar ister. Adres ve anahtar
  // %APPDATA%\KenarNotlari\control.json dosyasında durur; uygulama kapanınca silinir.
  const controlFile = path.join(userDir, 'control.json');
  let controlServer = null;

  function handleControl(op, args) {
    if (op === 'open_sticky') {
      if (!findNote(args && args.id)) throw Object.assign(new Error('Bu kimlikli not yok.'), { userError: true });
      openSticky(args.id);
      return { opened: true, id: args.id };
    }
    if (op === 'ping') return { app: 'NomadApp', version: app.getVersion() };
    if (!notesOps.MUTATING.has(op)) return notesOps.run(data, op, args);
    const a = notesOps.prepare(op, args);
    let result;
    // mainChange: panel bu değişikliği görmeden eski veriyi kaydederse değişiklik yeniden uygulanır
    mainChange(d => { const r = notesOps.run(d, op, a); if (d === data) result = r; });
    scheduleSave();
    broadcast(null);
    closeOrphanStickies();
    return result;
  }

  function startControlServer() {
    if (controlServer) return;
    const token = crypto.randomBytes(24).toString('hex');
    controlServer = http.createServer((req, res) => {
      const reply = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); };
      if (req.method !== 'POST' || req.url !== '/api' || req.headers['x-kenar-token'] !== token) return reply(403, { ok: false, error: 'izin yok' });
      let body = '';
      req.on('data', c => { body += c; if (body.length > 2e6) req.destroy(); });
      req.on('end', () => {
        try {
          const { op, args } = JSON.parse(body || '{}');
          reply(200, { ok: true, result: handleControl(op, args || {}) });
        } catch (e) {
          reply(200, { ok: false, error: e.userError ? e.message : 'Uygulama hatası: ' + e.message });
        }
      });
    });
    controlServer.on('error', e => console.error('Kontrol sunucusu:', e));
    controlServer.listen(0, '127.0.0.1', () => {
      const { port } = controlServer.address();
      try { writeJSONAtomic(controlFile, { port, token, pid: process.pid }); } catch (e) { console.error(e); }
    });
  }
  function stopControlServer() {
    try { if (controlServer) controlServer.close(); } catch {}
    controlServer = null;
    try {
      const c = readJSON(controlFile, null);
      if (c && c.pid === process.pid) fs.unlinkSync(controlFile);
    } catch {}
  }

  // ---------- Claude ayar dosyası (claude_desktop_config.json) ----------
  // ⚙ → "Claude bağlantısı" açılınca uygulama kendi MCP girdisini Claude ayarına yazar.
  // MCP sunucusu uygulamanın kendi exe'si ile Node modunda çalışır (ELECTRON_RUN_AS_NODE):
  // ayrıca Node.js kurulu olması ya da proje klasörünün durması gerekmez.
  // Normal kurulum %APPDATA%\Claude'u okur. Microsoft Store kurulumu ise (Packages\Claude_*) aynı dosyayı
  // kendi paket klasöründen okur: ...\LocalCache\Roaming\Claude. Store paketi varsa dosya orada henüz
  // olmasa bile oraya da yazılır; ikisine birden yazmak zararsız, hangisi okunursa okunsun girdi orada olur.
  function claudeConfigFiles() {
    const appData = process.env.APPDATA || app.getPath('appData');
    const localAppData = process.env.LOCALAPPDATA || path.join(path.dirname(appData), 'Local');
    const list = [path.join(appData, 'Claude', 'claude_desktop_config.json')];
    try {
      const pk = path.join(localAppData, 'Packages');
      for (const d of fs.readdirSync(pk)) {
        if (/^Claude_/i.test(d)) list.push(path.join(pk, d, 'LocalCache', 'Roaming', 'Claude', 'claude_desktop_config.json'));
      }
    } catch {}
    // Store sürümünün güncel hali ayarı burada tutuyor: %LOCALAPPDATA%\Claude-Data\claude_<paket>\
    // (bu makinede doğrulandı: Unreal ve Blender girdileri bu dosyada)
    try {
      const cd = path.join(localAppData, 'Claude-Data');
      for (const d of fs.readdirSync(cd)) {
        const f = path.join(cd, d, 'claude_desktop_config.json');
        if (/^claude_/i.test(d) && fs.existsSync(f)) list.push(f);
      }
    } catch {}
    return list;
  }
  function mcpEntry() {
    const base = app.isPackaged ? path.join(process.resourcesPath, 'app.asar.unpacked') : path.resolve(__dirname, '..');
    return { command: process.execPath, args: [path.join(base, 'mcp', 'server.js')], env: { ELECTRON_RUN_AS_NODE: '1' } };
  }
  const sameEntry = (a, b) => !!a && JSON.stringify({ c: a.command, a: a.args, e: a.env || {} }) === JSON.stringify({ c: b.command, a: b.args, e: b.env || {} });
  // 'ok' | 'outdated' | 'missing'
  function claudeEntryStatus() {
    const want = mcpEntry();
    let any = false, all = true;
    for (const f of claudeConfigFiles()) {
      const cfg = readJSON(f, null);
      const cur = cfg && cfg.mcpServers && cfg.mcpServers['kenar-notlari'];
      if (cur) any = true;
      if (!sameEntry(cur, want)) all = false;
    }
    return all ? 'ok' : any ? 'outdated' : 'missing';
  }
  // Girdiyi yaz; diğer sunuculara dokunma, değiştirmeden önce yedek al
  function installClaudeEntry() {
    const want = mcpEntry();
    let changed = false;
    for (const f of claudeConfigFiles()) {
      let cfg = {};
      if (fs.existsSync(f)) {
        const raw = fs.readFileSync(f, 'utf8');
        try { cfg = raw.trim() ? JSON.parse(raw) : {}; }
        catch { throw Object.assign(new Error('Claude ayar dosyası bozuk görünüyor, dokunmadım: ' + f), { userError: true }); }
      }
      cfg.mcpServers = cfg.mcpServers || {};
      if (sameEntry(cfg.mcpServers['kenar-notlari'], want)) continue;
      if (fs.existsSync(f)) fs.copyFileSync(f, f.replace(/\.json$/, '.kenar-yedek.json'));
      cfg.mcpServers['kenar-notlari'] = want;
      writeJSONAtomic(f, cfg);
      changed = true;
    }
    return changed;
  }
  // Ayar hiç seçilmediyse: Claude ayarında girdi varsa (ör. .bat ile kurulduysa) açık say
  function isClaudeOn() {
    if (settings.claudeAccess === true) return true;
    if (settings.claudeAccess === false) return false;
    return claudeEntryStatus() !== 'missing';
  }
  function dockToast(msg) { if (dock && !dock.isDestroyed()) dock.webContents.send('toast', msg); }

  function setClaudeAccess(on) {
    if (on) {
      let changed = false;
      try { changed = installClaudeEntry(); }
      catch (e) { dockToast(e.userError ? e.message : 'Claude ayarı yazılamadı: ' + e.message); pushSettings(); return; }
      settings.claudeAccess = true; saveSettings();
      startControlServer();
      dockToast(changed
        ? 'Claude bağlantısı açıldı. Etkinleşmesi için Claude uygulamasını tamamen kapatıp (tepsiden de) yeniden aç.'
        : 'Claude bağlantısı açık.');
    } else {
      settings.claudeAccess = false; saveSettings();
      stopControlServer();
      dockToast('Claude bağlantısı kapatıldı. Claude notlarını artık okuyamaz ve değiştiremez.');
    }
    pushSettings();
  }

  // ---------- şirket notları (Firebase) ----------
  // Giriş bilgileri Windows'un kendi şifrelemesiyle (DPAPI / safeStorage) saklanır.
  const companyAuthFile = path.join(userDir, 'company-auth.json');
  const companyCacheFile = path.join(userDir, 'company-cache.json');
  const companyStore = {
    loadAuth() {
      try {
        const w = readJSON(companyAuthFile, null); if (!w) return null;
        const txt = w.enc ? safeStorage.decryptString(Buffer.from(w.data, 'base64')) : Buffer.from(w.data, 'base64').toString('utf8');
        return JSON.parse(txt);
      } catch { return null; }
    },
    saveAuth(a) {
      try {
        const txt = JSON.stringify(a);
        const enc = safeStorage.isEncryptionAvailable();
        const data = (enc ? safeStorage.encryptString(txt) : Buffer.from(txt, 'utf8')).toString('base64');
        writeJSONAtomic(companyAuthFile, { enc, data });
      } catch (e) { console.error('Şirket girişi saklanamadı:', e); }
    },
    clearAuth() { try { fs.unlinkSync(companyAuthFile); } catch {} },
    loadCache() { return readJSON(companyCacheFile, null); },
    saveCache(c) { try { writeJSONAtomic(companyCacheFile, c); } catch {} }
  };
  const company = new CompanySync({ store: companyStore });
  // panolar (panelin kendisi, pano kipinde) ekip ve hatırlatıcı olaylarını panelle birlikte alır
  const BOARD_CHANNELS = new Set(['company:data', 'company:locks', 'company:status', 'company:presence', 'company:imgReady', 'reminders', 'icons:data']);
  const toDock = (ch, ...a) => {
    if (dock && !dock.isDestroyed()) dock.webContents.send(ch, ...a);
    if (BOARD_CHANNELS.has(ch)) for (const w of liveBoards()) if (w.space !== 'personal' || ch === 'company:status') w.webContents.send(ch, ...a);
  };
  company.on('data', d => { toDock('company:data', d); teamStickiesData(d); fetchTeamImages(d); });
  company.on('status', st => {
    toDock('company:status', companyPublic(st));
    if (st === 'online') { retryTeamUploads(); fetchTeamImages(company.uiState()); cleanupTeamImages(); }
  });
  company.on('locks', l => { toDock('company:locks', l); teamStickiesLocks(l); });
  company.on('inbox', m => handleInbox(m));
  company.on('icons', (list, trash) => {
    toDock('icons:data', list, trash || []);
    fetchTeamImageNames([...iconImageNames(list), ...(trash || []).flatMap(t => [t.preview, t.shot])].filter(Boolean));
    iconActivity(list); exportIconsSoon(); trackIconFiles(list); purgeOldIconTrash();
    if (settings.iconFileTrash && Object.keys(settings.iconFileTrash).length && !iconPurgeT) purgeIconFilesSoon(3000);   // önceki açılıştan kalan silmeler
  });
  company.on('presence', l => toDock('company:presence', l));
  company.on('error', msg => dockToast(msg));
  // Drive'dan (başka bilgisayar ya da telefon) gelen kişisel notlar: yalnızca bu bilgisayara ait alanlar (hatırlatıcı) korunur
  function applyRemoteNotes(ui) {
    if (!ui || !Array.isArray(ui.tabs)) return;
    const keep = {};
    for (const t of data.tabs || []) for (const n of t.notes || []) if (Number.isFinite(n.remind)) keep[n.id] = n.remind;
    const clean = n => { const { by, byUid, ...rest } = n; if (keep[n.id]) rest.remind = keep[n.id]; return rest; };
    const tabs = ui.tabs.map(t => ({ id: t.id, name: t.name, color: t.color, notes: (t.notes || []).map(clean) }));
    const trash = (ui.trash || []).map(e => { const { by, byUid, ...rest } = e; return rest; });
    const templates = ui.templates || [];
    const same = JSON.stringify(tabs) === JSON.stringify(data.tabs || []) && JSON.stringify(trash) === JSON.stringify(data.trash || [])
      && JSON.stringify(templates) === JSON.stringify(data.templates || []);
    if (same) return;
    mainChange(d => {
      d.tabs = tabs; d.trash = trash;
      if (templates.length || Array.isArray(d.templates)) d.templates = templates;
      if (d.active && !tabs.some(t => t.id === d.active)) d.active = tabs[0] ? tabs[0].id : null;
    });
    scheduleSave();
    broadcast(null);
  }
  // İkonlarım: kişisel ikon takibi, veriler kullanıcının Google Drive'ında (src/picons.js)
  let dataLoaded; const dataReady = new Promise(r => { dataLoaded = r; });   // ayarlar ve notlar okununca (açılışta)
  const picons = setupPersonalIcons({
    ipcMain, dialog, shell, BrowserWindow, safeStorage, userDir, toDock, toast: dockToast, readJSON, writeJSONAtomic, whenReady: () => dataReady, log: startLog,
    makeThumb, shrinkImage: (b, x) => shrinkImage(b, x, TEAM_IMG_MAX), saveThumb, prepImage: prepTeamImage, safeFile, newId, hasImage: name => !!imgDirOf(name),
    myName: () => (company.auth && company.auth.name) || '',
    // kişisel notlar ↔ Drive (telefonda Kişisel › Notlarım)
    teamName: () => (company.auth && company.auth.name) || '', setTeamName: n => { company.setName(n); toDock('company:status', companyPublic()); },
    getNotes: () => data, notesImagesDir: () => imagesDir(), applyNotes: ui => applyRemoteNotes(ui),
    backupNotes: () => {   // backups/notes-drive-oncesi-…json (günlük yedek temizliği bunu silmez)
      try { fs.mkdirSync(backupDir(), { recursive: true }); writeJSONAtomic(path.join(backupDir(), `notes-drive-oncesi-${new Date().toISOString().replace(/[:.]/g, '-')}.json`), data); }
      catch (e) { console.error('Drive öncesi yedek alınamadı:', e); }
    }
  });
  notesHook = () => picons.notesChanged();

  // ---------- ekip notlarındaki resimler ----------
  // Resim gönderilmeden önce küçültülür (en uzun kenar 2560 px; büyük olanlar JPEG). Ad, içeriğin özeti:
  // aynı resim iki kez eklenirse bir kez saklanır. Gönderilemezse (çevrimdışı) bağlanınca yeniden denenir.
  const TEAM_IMG_MAX = 2560, TEAM_IMG_LIMIT = 4e6;
  const mimeOf = name => 'image/' + (path.extname(name).slice(1).toLowerCase().replace('jpg', 'jpeg'));
  const teamUploadsFile = () => path.join(teamImagesDir(), 'gonderilecek.json');
  const teamUploads = new Set((readJSON(path.join(userDir, 'team-images', 'gonderilecek.json'), []) || []).filter(x => typeof x === 'string'));
  const saveTeamUploads = () => { try { fs.mkdirSync(teamImagesDir(), { recursive: true }); writeJSONAtomic(teamUploadsFile(), [...teamUploads]); } catch {} };
  function prepTeamImage(buf, ext) {
    ext = String(ext || 'png').toLowerCase().replace('jpeg', 'jpg');
    if (!['png', 'jpg', 'webp', 'gif', 'bmp'].includes(ext)) ext = 'png';
    let out = buf, oext = ext;
    const img = ext === 'gif' ? null : nativeImage.createFromBuffer(buf);   // hareketli GIF olduğu gibi gider
    if (img && !img.isEmpty()) {
      const { width, height } = img.getSize();
      const big = Math.max(width, height) > TEAM_IMG_MAX;
      if (big || buf.length > 1.2e6 || ext === 'bmp') {
        const r = big ? img.resize(width >= height ? { width: TEAM_IMG_MAX, quality: 'good' } : { height: TEAM_IMG_MAX, quality: 'good' }) : img;
        const png = ext === 'png' ? r.toPNG() : null;               // ekran görüntüsü PNG'yse ve yeterince küçükse net kalsın
        if (png && png.length <= 1.2e6) { out = png; oext = 'png'; } else { out = r.toJPEG(88); oext = 'jpg'; }
      }
    }
    return out.length > TEAM_IMG_LIMIT ? null : { buf: out, ext: oext };
  }
  async function addTeamImage(buf, ext) {
    if (!company.canImages()) return { error: 'Ekibe bağlı değilsin' };
    const s = await shrinkImage(buf, ext, TEAM_IMG_MAX);
    const p = s && s.buf && s.buf.length <= TEAM_IMG_LIMIT ? s : prepTeamImage(buf, ext);
    if (!p) return { error: 'Resim çok büyük (en fazla 4 MB)' };
    const name = crypto.createHash('sha1').update(p.buf).digest('hex').slice(0, 24) + '.' + p.ext;
    fs.mkdirSync(teamImagesDir(), { recursive: true });
    const file = path.join(teamImagesDir(), name);
    if (!fs.existsSync(file)) fs.writeFileSync(file, p.buf);
    if (p.thumb) saveThumb(teamImagesDir(), name, p.thumb); else makeThumb(name);
    const uploaded = await company.putImage(name, p.buf, mimeOf(name));
    if (!uploaded) { teamUploads.add(name); saveTeamUploads(); scheduleTeamRetry(); }
    return { name, uploaded };
  }
  let teamRetryT = null;
  const scheduleTeamRetry = () => { if (!teamRetryT) teamRetryT = setTimeout(() => { teamRetryT = null; retryTeamUploads(); fetchTeamImages(company.uiState()); }, 60000); };
  async function retryTeamUploads() {
    if (!teamUploads.size || !company.canImages()) return;
    for (const name of [...teamUploads]) {
      const f = path.join(teamImagesDir(), name);
      if (!fs.existsSync(f)) { teamUploads.delete(name); continue; }
      if (await company.putImage(name, fs.readFileSync(f), mimeOf(name))) teamUploads.delete(name);
      else { scheduleTeamRetry(); break; }
    }
    saveTeamUploads();
  }
  // panodaki notların bu bilgisayarda olmayan resimlerini indir (her resim bir kez)
  const teamFetch = new Map();   // ad → 'busy' ya da son başarısız deneme zamanı
  function fetchTeamImages(ui) {
    if (!ui || !Array.isArray(ui.tabs)) return;
    fetchTeamImageNames(ui.tabs.flatMap(t => (t.notes || []).flatMap(n => n.images || [])));
  }
  const iconImageNames = list => (list || []).flatMap(ic => [ic.preview, ic.shot, ...(ic.refs || []), ...ic.files.map(f => f.img), ...ic.chat.flatMap(m => m.images || [])]).filter(Boolean);
  function fetchTeamImageNames(names) {
    if (!company.canImages()) return;
    for (const name of new Set(names)) {
      if (imgDirOf(name)) continue;
      const st = teamFetch.get(name);
      if (st === 'busy' || (st && Date.now() - st < 60000)) continue;
      teamFetch.set(name, 'busy');
      company.getImage(name).then(buf => {
        if (!buf || !buf.length) { teamFetch.set(name, Date.now()); scheduleTeamRetry(); return; }
        fs.mkdirSync(teamImagesDir(), { recursive: true });
        fs.writeFileSync(path.join(teamImagesDir(), name), buf);
        makeThumb(name);
        teamFetch.delete(name);
        toDock('company:imgReady', name);
        for (const w of stickyWins.values()) if (w && !w.isDestroyed() && w.space === 'company') w.webContents.send('sticky:imgReady', name);
      }).catch(() => { teamFetch.set(name, Date.now()); scheduleTeamRetry(); });
    }
  }
  // panoda artık hiçbir notun kullanmadığı ekip resimlerini 2 hafta sonra yerelden sil (sunucuda kalır)
  let teamCleaned = false;
  function cleanupTeamImages() {
    if (teamCleaned) return;
    teamCleaned = true;
    try {
      const dir = teamImagesDir();
      if (!fs.existsSync(dir)) return;
      const ui = company.uiState();
      const used = new Set(ui.tabs.flatMap(t => t.notes.flatMap(n => n.images || [])).concat((ui.trash || []).flatMap(e => e.images || []), iconImageNames(company.iconsState())));
      (settings.refs || []).forEach(r => { const m = /^kref:\/\/img\/(.+)$/.exec(r.src || ''); if (m) used.add(decodeURIComponent(m[1])); });
      teamUploads.forEach(n => used.add(n));
      const old = Date.now() - 14 * 86400e3;
      for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!d.isFile() || !IMG_RE.test(d.name) || used.has(d.name)) continue;
        const full = path.join(dir, d.name);
        if (fs.statSync(full).mtimeMs < old) { fs.unlinkSync(full); try { fs.unlinkSync(path.join(dir, 'thumbs', d.name + '.jpg')); } catch {} }
      }
    } catch (e) { console.error('Ekip resmi temizliği:', e); }
  }
  // GitHub'dan derlenen kurulu sürümde app-update.yml depo bilgisini taşır → ekibe verilecek indirme bağlantısı
  let downloadUrlCache;
  function downloadUrl() {
    if (downloadUrlCache !== undefined) return downloadUrlCache;
    downloadUrlCache = null;
    try {
      const y = fs.readFileSync(path.join(process.resourcesPath || '', 'app-update.yml'), 'utf8');
      const owner = (/^owner:\s*['"]?([^'"\s]+)/m.exec(y) || [])[1];
      const repo = (/^repo:\s*['"]?([^'"\s]+)/m.exec(y) || [])[1];
      if (owner && repo) downloadUrlCache = `https://github.com/${owner}/${repo}/releases/latest/download/NomadApp-Setup.exe`;
    } catch {}
    return downloadUrlCache;
  }
  function companyPublic(st = company.publicStatus()) {
    return { ...st, code: company.cfg ? connectionCode(company.cfg) : null, downloadUrl: downloadUrl() };
  }
  // invoke yanıtları: hata fırlatmak yerine { error } döndür (arayüz Türkçe mesajı gösterir)
  const safe = fn => async (e, ...a) => {
    try { return await fn(...a); }
    catch (err) { return { error: err && err.userError ? err.message : 'Beklenmeyen hata: ' + (err && err.message) }; }
  };
  ipcMain.handle('company:get', safe(async () => { setTimeout(() => { company.emitData(true); company.emitPresence(true); }, 0); return companyPublic(); }));
  const uErr = msg => Object.assign(new Error(msg), { userError: true });
  // Yapıştırılan metne göre:
  //   SN2:… ekip kodu      → o ekibe katıl (ad gerekir)
  //   firebaseConfig / adres → yeni ekip kur, gizli ekip kodunu üret (ad gerekir)
  //   SN1:… (eski, hesaplı) → e-posta/şifre girişine geç
  ipcMain.handle('company:configure', safe(async (text, name) => {
    const raw = String(text || '').trim();
    const c = parseConnection(raw);
    if (!c && /apiKey/.test(raw))
      throw uErr('Kodda veritabanı adresi (databaseURL) yok. Firebase’de Realtime Database sayfasının üstündeki https://…firebasedatabase.app ya da https://…firebaseio.com adresini kopyalayıp kodun altına ekle, öyle yapıştır.');
    if (!c && /^SN\d:/.test(raw)) throw uErr('Bu ekip kodu bozuk ya da eksik kopyalanmış. Kodu baştan sona tekrar kopyala.');
    if (!c) throw uErr('Bu metinde ekip kodu ya da Firebase bilgisi bulunamadı. Arkadaşından aldığın SN2: ile başlayan kodu ya da Firebase’deki firebaseConfig kodunu yapıştır.');
    const legacy = /^SN1:/.test(raw);
    if (!legacy && !String(name || '').trim()) throw uErr('Adını yaz; notlarda kimin yazdığı böyle görünecek.');
    const created = !legacy && !c.team;
    const cfg = legacy ? c : { databaseURL: c.databaseURL, team: c.team || newTeamKey() };
    settings.company = cfg; saveSettings();
    company.configure(cfg);
    if (!legacy) await company.join(name);
    return { ...companyPublic(), created };
  }));
  // kodla kullanımda tekrar katılmak (ekipten çıktıktan sonra) ya da hesaplıdan koda geçmek
  ipcMain.handle('company:join', safe(async name => { await company.join(name); picons.setProfileName(name); return companyPublic(); }));
  ipcMain.handle('company:toKeyMode', safe(async name => {
    if (!settings.company || !settings.company.databaseURL) throw uErr('Önce Firebase bilgisini yapıştır.');
    if (!String(name || '').trim()) throw uErr('Adını yaz; notlarda kimin yazdığı böyle görünecek.');
    company.signOut();
    const cfg = { databaseURL: settings.company.databaseURL, team: newTeamKey() };
    settings.company = cfg; saveSettings();
    company.configure(cfg);
    await company.join(name);
    return { ...companyPublic(), created: true };
  }));
  ipcMain.handle('company:disconnect', safe(async () => {
    company.signOut(); settings.company = null; saveSettings(); company.configure(null); return companyPublic();
  }));
  ipcMain.handle('company:signIn', safe(async ({ email, password }) => { await company.signIn(email, password); return companyPublic(); }));
  ipcMain.handle('company:signUp', safe(async ({ email, password, name }) => { await company.signUp(email, password, name); return companyPublic(); }));
  ipcMain.handle('company:signOut', safe(async () => { company.signOut(); return companyPublic(); }));
  ipcMain.handle('company:sendVerification', safe(async () => company.sendVerification()));
  ipcMain.handle('company:resetPassword', safe(async email => company.resetPassword(email)));
  ipcMain.handle('company:retry', safe(async () => { company.retryNow(); return companyPublic(); }));
  ipcMain.handle('company:setName', safe(async name => { company.setName(name); picons.setProfileName(name); return companyPublic(); }));
  ipcMain.on('company:save', (e, ui) => company.saveUi(ui));
  const lockTeam = safe(async id => company.lock(id));
  ipcMain.handle('company:lock', async (e, id) => {
    const r = await lockTeam(e, id);
    const w = boardOf(e);
    if (w && r && r.ok) w.teamLocks.add(id);
    return r;
  });
  ipcMain.on('company:unlock', (e, id) => { const w = boardOf(e); if (w) w.teamLocks.delete(id); company.unlock(id); });
  ipcMain.handle('company:sendSticky', (e, uid, noteId) => {
    if (typeof uid !== 'string' || typeof noteId !== 'string') return false;
    const f = findTeamNote(noteId);
    return company.sendToPerson(uid, { type: 'sticky', note: noteId, preview: f ? firstLine(f.note.text) : '' });
  });
  ipcMain.handle('company:history', safe(async id => company.history(id)));
  ipcMain.on('company:historyMark', (e, id) => { if (typeof id === 'string') company.markHistory(id); });
  ipcMain.handle('company:members', safe(async () => company.members()));
  ipcMain.handle('company:addMember', safe(async email => company.addMember(email)));
  ipcMain.handle('company:removeMember', safe(async key => company.removeMember(key)));

  // ---------- otomatik güncelleme (GitHub Releases) ----------
  // Kurulu sürüm, GitHub'da yayınlanan yeni sürümü arka planda indirir; "Yeniden başlat" deyince kurulur.
  // Kullanıcı hiç basmazsa uygulama kapanırken (ör. bilgisayar kapanırken) kendiliğinden kurulur.
  let updater = null, manualCheck = false;
  const update = { state: 'idle', version: null, percent: 0, error: '' };   // idle | checking | none | downloading | ready | error | unsupported
  // tepsi simgesinin üzerine gelince sürüm ve bekleyen güncelleme görünsün
  function updateTrayTip() {
    if (!tray) return;
    const ready = update.state === 'ready' && update.version ? ` · ${update.version} hazır, kurmak için tepsi menüsü` : '';
    tray.setToolTip(`NomadApp ${app.getVersion()}${ready}`);
  }
  const updateChanged = () => { pushSettings(); rebuildTray(); updateTrayTip(); };
  function initUpdater() {
    if (!app.isPackaged) { update.state = 'unsupported'; update.error = 'Geliştirme sürümünde otomatik güncelleme yok.'; return; }
    try { updater = require('electron-updater').autoUpdater; }
    catch { update.state = 'unsupported'; update.error = 'Bu kurulum otomatik güncellemeyi desteklemiyor.'; return; }
    updater.autoDownload = true;
    updater.autoInstallOnAppQuit = true;
    updater.logger = null;
    updater.on('checking-for-update', () => { update.state = 'checking'; updateChanged(); });
    updater.on('update-not-available', () => {
      update.state = 'none'; update.error = ''; updateChanged();
      if (manualCheck) dockToast(`NomadApp güncel (sürüm ${app.getVersion()})`);
      manualCheck = false;
    });
    updater.on('update-available', info => {
      update.state = 'downloading'; update.version = (info && info.version) || null; update.percent = 0; updateChanged();
      if (manualCheck) dockToast(`Yeni sürüm ${update.version || ''} indiriliyor…`);
      manualCheck = false;
    });
    updater.on('download-progress', p => {
      const pc = Math.floor((p && p.percent) || 0);
      if (Math.floor(pc / 10) !== Math.floor(update.percent / 10)) { update.percent = pc; pushSettings(); }
      else update.percent = pc;
    });
    updater.on('update-downloaded', info => {
      update.state = 'ready'; update.version = (info && info.version) || update.version; update.percent = 100; updateChanged();
      startLog(`güncelleme indi: v${update.version} (kapanınca ya da "Şimdi kur" ile kurulur)`);
      toDock('update:ready', update.version);
    });
    updater.on('error', e => {
      // internet yoksa vb. sessizce geç; elle denetlendiyse söyle
      const was = update.state;
      update.state = was === 'ready' ? 'ready' : 'error';
      update.error = String((e && e.message) || e || '').split('\n')[0].slice(0, 160);
      updateChanged();
      if (manualCheck) dockToast('Güncelleme denetlenemedi. İnternet bağlantını kontrol et.');
      manualCheck = false;
    });
    setTimeout(() => checkUpdates(false), 20e3);
    setInterval(() => checkUpdates(false), 3 * 3600e3);
  }
  function checkUpdates(manual) {
    if (!updater) { if (manual) dockToast(update.error || 'Otomatik güncelleme kullanılamıyor.'); return; }
    if (update.state === 'ready') { if (manual) toDock('update:ready', update.version); return; }
    if (update.state === 'downloading' || update.state === 'checking') { if (manual) dockToast('Güncelleme zaten indiriliyor…'); return; }
    manualCheck = !!manual;
    try { const r = updater.checkForUpdates(); if (r && r.catch) r.catch(() => {}); } catch {}
  }
  function installUpdate() {
    if (!updater || update.state !== 'ready') return;
    // sessiz kur ve yeni sürümü aç; notlar ve pencere konumları before-quit'te kaydedilir
    startLog(`güncelleme kuruluyor: v${update.version}`);
    allowClose = true;
    setImmediate(() => { try { updater.quitAndInstall(true, true); } catch (e) { console.error(e); } });
  }
  ipcMain.on('update:check', () => checkUpdates(true));
  ipcMain.on('update:install', () => installUpdate());

  // ---------- tepsi ----------
  function notify(msg) {
    if (tray) tray.displayBalloon({ title: 'NomadApp', content: msg, iconType: 'info' });
  }

  function setVisible(v) {
    if (isApp()) { if (v) showApp(); else { hidden = true; if (dock && !dock.isDestroyed()) dock.hide(); rebuildTray(); } return; }
    hidden = !v;
    if (!dock) return;
    if (v) { dock.showInactive(); applyLayout(); } else dock.hide();
    rebuildTray();
  }

  function rebuildTray() {
    if (!tray) return;
    const cur = findDisplay(settings.pos);
    const displays = sortedDisplays();
    const primaryId = screen.getPrimaryDisplay().id;
    const openAtLogin = isOpenAtLogin();
    const np = notifyPrefs();
    const tail = [
      { label: snoozed() ? `Bildirimler susturuldu (bitiş ${hhmm(np.snoozeUntil)})` : 'Bildirimler', submenu: [
        { label: 'Ekip bildirimleri', type: 'checkbox', checked: np.team, click: m => setNotify({ team: m.checked }) },
        { label: 'İkon bildirimleri', type: 'checkbox', checked: np.icons, click: m => setNotify({ icons: m.checked }) },
        { type: 'separator' },
        ...(snoozed() ? [{ label: 'Susturmayı kaldır', click: () => setNotify({ snoozeUntil: 0 }) }] : []),
        { label: '1 saat sustur', click: () => setNotify({ snoozeUntil: Date.now() + 3600e3 }) },
        { label: 'Sabaha kadar sustur (09:00)', click: () => setNotify({ snoozeUntil: morningAt(9) }) },
        { type: 'separator' },
        { label: 'Bildirim ayarları…', click: openNotifySettings }
      ] },
      { label: 'Windows açılışında başlat', type: 'checkbox', checked: openAtLogin, click: m => setSetting('openAtLogin', m.checked) },
      { label: `Açık resimleri kapat (${refWins.size})`, enabled: refWins.size > 0, click: () => [...refWins].forEach(w => w.close()) },
      { type: 'separator' },
      { label: 'Veri klasörünü aç', click: () => doAction('openDataDir') },
      { label: 'Veri klasörünü değiştir…', click: () => doAction('chooseDataDir') },
      { label: 'Yedekleri aç', click: () => doAction('openBackups') },
      { type: 'separator' },
      update.state === 'ready'
        ? { label: `Güncellemeyi kur (${update.version}) ve yeniden başlat`, click: installUpdate }
        : { label: `Güncellemeleri denetle (sürüm ${app.getVersion()})`, enabled: !!updater, click: () => checkUpdates(true) },
      { type: 'separator' },
      { label: 'Çıkış', click: () => app.quit() }
    ];
    if (isApp()) {
      tray.setContextMenu(Menu.buildFromTemplate([
        { label: 'NomadApp’ı aç', accelerator: settings.hotkeyToggle, click: showApp },
        { label: 'Hızlı not', accelerator: settings.hotkeyQuick, click: showQuick },
        { type: 'separator' },
        { label: 'Kenar çubuğu olarak kullan (eski görünüm)', type: 'checkbox', checked: false, click: () => switchMode(false) },
        ...tail
      ]));
      return;
    }
    const menu = Menu.buildFromTemplate([
      { label: 'Hızlı not', accelerator: settings.hotkeyQuick, click: showQuick },
      { label: 'Uygulama penceresi olarak kullan', click: () => switchMode(true) },
      { type: 'separator' },
      { label: 'Ekran', submenu: [
        ...displays.map((d, i) => ({
          label: `Ekran ${i + 1} — ${d.size.width}×${d.size.height}${d.id === primaryId ? ' (birincil)' : ''}`,
          type: 'radio', checked: d.id === cur.id,
          click: () => moveToDisplay(d, settings.pos.mode === 'float' ? 'left' : settings.pos.mode)
        })),
        { type: 'separator' },
        { label: 'Ekran numaralarını göster', click: identifyDisplays }
      ] },
      { label: 'Konum', submenu: [
        { label: 'Sol kenar', type: 'radio', checked: settings.pos.mode === 'left', click: () => moveToDisplay(cur, 'left') },
        { label: 'Sağ kenar', type: 'radio', checked: settings.pos.mode === 'right', click: () => moveToDisplay(cur, 'right') },
        { label: 'Üst kenar', type: 'radio', checked: settings.pos.mode === 'top', click: () => moveToDisplay(cur, 'top') },
        { label: 'Serbest (sürükleyerek)', type: 'radio', checked: settings.pos.mode === 'float', enabled: settings.pos.mode === 'float' }
      ] },
      { label: 'Oyun modu (panel geç açılır)', type: 'checkbox', checked: !!settings.gameMode, click: m => setSetting('gameMode', m.checked) },
      { label: 'Arkada kalabilir (her zaman üstte değil)', type: 'checkbox', checked: !!settings.stayBehind, click: m => setSetting('stayBehind', m.checked) },
      ...tail
    ]);
    tray.setContextMenu(menu);
  }

  // ---------- Windows açılışında başlat ----------
  // Yazarken ve okurken AYNI yol/argüman verilmeli; yoksa Windows kaydı bulunamaz ve ayar "kapalı" görünür.
  // Kayıt adı sabit: kurulu sürüm, geliştirme sürümünün eski kaydının üstüne yazar (iki kayıt oluşmaz).
  const LOGIN_NAME = 'KenarNotlari';   // Windows'ta "Run" kaydının adı (eski sürümlerle aynı)
  function loginOpts() {
    return app.isPackaged
      ? { name: LOGIN_NAME, path: process.execPath, args: [LOGIN_ARG] }
      : { name: LOGIN_NAME, path: process.execPath, args: [path.resolve(__dirname, '..'), LOGIN_ARG] };
  }
  // Windows'ta Electron'un "openAtLogin" değeri kayıtları yalnızca varsayılan adla (uygulama kimliği) arar;
  // biz kendi adımızla yazdığımız için kaydı başlangıç listesinden (launchItems) buluyoruz.
  function loginItem() {
    try {
      const s = app.getLoginItemSettings(loginOpts());
      if (!Array.isArray(s.launchItems)) return s.openAtLogin ? { name: LOGIN_NAME, enabled: true, args: [] } : null;
      return s.launchItems.find(it => it && it.name === LOGIN_NAME) || null;
    } catch { return null; }
  }
  // Görev Yöneticisi'nden kapatılmışsa (enabled: false) açık sayılmaz
  function isOpenAtLogin() { const it = loginItem(); return !!(it && it.enabled !== false); }
  function describeLogin() {
    const it = loginItem();
    if (!it) return 'kayıt yok';
    return `${it.enabled === false ? 'Görev Yöneticisi’nden KAPATILMIŞ' : 'açık'} · ${it.path || ''}`;
  }
  function setOpenAtLogin(on) {
    settings.openAtLogin = !!on;
    if (on) settings.loginArgV = LOGIN_ARG_V;
    saveSettings();
    try { app.setLoginItemSettings({ openAtLogin: !!on, ...loginOpts() }); }
    catch (e) { startLog('açılış kaydı yazılamadı: ' + ((e && e.message) || e)); }
    startLog(`Windows açılışında başlat ${on ? 'açıldı' : 'kapatıldı'} → ${describeLogin()}`);
  }
  // Her açılışta: kullanıcı açık istediyse kayıt yerinde ve doğru mu? Değilse onar (güncelleme, taşınma vb.)
  function reconcileLogin() {
    if (process.platform !== 'win32' || !app.isPackaged) return;
    const it = loginItem();
    if (settings.openAtLogin === undefined) {   // eski sürümden geçiş: kayıt varsa istek "açık" sayılır
      settings.openAtLogin = !!(it && it.enabled !== false); saveSettings();
    }
    if (settings.openAtLogin) {
      const want = String(process.execPath).toLowerCase();
      const okPath = it && String(it.path || '').toLowerCase() === want;
      // Electron kayıttaki "--" ile başlayan bayrakları listelemiyor; açılış işaretinin eklendiği bir kez not edilir
      const okArgs = settings.loginArgV === LOGIN_ARG_V;
      if (!it || !okPath || !okArgs) {
        try { app.setLoginItemSettings({ openAtLogin: true, enabled: !(it && it.enabled === false), ...loginOpts() }); } catch {}
        settings.loginArgV = LOGIN_ARG_V; saveSettings();
        startLog(`açılış kaydı ${it ? 'güncellendi' : 'kayıptı, yeniden yazıldı'}`);
      }
    }
    startLog('açılış kaydı: ' + describeLogin());
  }

  // ---------- ayarlar ve eylemler ----------
  // Tema: gece (koyu), açık, sistem (Windows'un açık/koyu ayarını izler). Eski adlar: dark → gece, paper → açık
  // ---------- bilgisayardaki yazı tipleri ----------
  // Windows'un yazı tipi listesi (GDI+): kişiye özel kurulanlar da gelir. Sonuç bir gün önbellekte tutulur.
  const FONT_CACHE_MS = 24 * 3600e3;
  let fontList = null, fontJob = null, fontsRefreshed = false;
  const fontsCacheFile = () => path.join(userDir, 'fonts-cache.json');
  function cleanFontList(arr) {
    const seen = new Set(), out = [];
    for (const raw of arr || []) {
      const n = String(raw || '').replace(/\uFEFF/g, '').replace(BAD_FONT_CHARS, '').trim().slice(0, 80);
      if (!n || n.startsWith('@')) continue;
      const k = n.toLocaleLowerCase('tr');
      if (seen.has(k)) continue;
      seen.add(k); out.push(n);
    }
    return out.sort((a, b) => a.localeCompare(b, 'tr', { sensitivity: 'base' }));
  }
  function readSystemFonts() {
    if (process.platform !== 'win32') return Promise.resolve([]);
    const ps = '[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false; Add-Type -AssemblyName System.Drawing; ' +
      '(New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name }';
    return new Promise(resolve => {
      try {
        execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps],
          { windowsHide: true, timeout: 20000, maxBuffer: 8 * 1024 * 1024, encoding: 'utf8' },
          (err, out) => resolve(err || !out ? [] : cleanFontList(String(out).replace(/\uFEFF/g, '').split(/\r?\n/))));
      } catch { resolve([]); }
    });
  }
  // fresh: bu açılışta henüz yenilenmediyse Windows'tan yeniden oku (yeni kurulan yazı tipleri gelsin)
  function systemFonts(fresh) {
    if (!fontList) {
      const c = readJSON(fontsCacheFile(), null);
      if (c && Array.isArray(c.list) && c.list.length) fontList = { at: Number(c.at) || 0, list: cleanFontList(c.list) };
    }
    const refresh = () => fontJob || (fontJob = readSystemFonts().then(list => {
      fontJob = null;
      if (list.length) { fontList = { at: Date.now(), list }; try { writeJSONAtomic(fontsCacheFile(), fontList); } catch {} }
      return (fontList && fontList.list) || [];
    }));
    if (fresh && !fontsRefreshed) { fontsRefreshed = true; return refresh(); }
    if (fontList && fontList.list.length) {
      if (Date.now() - fontList.at >= FONT_CACHE_MS) refresh();
      return Promise.resolve(fontList.list);
    }
    fontsRefreshed = true;
    return refresh();
  }

  function normTheme(v) {
    if (v === 'night' || v === 'dark') return 'night';
    if (v === 'light' || v === 'paper') return 'light';
    if (v === 'system') return 'system';
    if (v === 'custom') return 'custom';
    return 'night';
  }
  function publicSettings() {
    return {
      panelPinned: settings.panelPinned !== false,
      theme: normTheme(settings.theme),
      customTheme: settings.customTheme || null,
      statusColors: settings.statusColors || null,
      notify: notifyPrefs(),
      gameMode: !!settings.gameMode,
      stayBehind: !!settings.stayBehind,
      appMode: isApp(),
      fonts: { ...DEFAULT_SETTINGS.fonts, ...(settings.fonts || {}) },
      autoHide: settings.autoHide,
      openAtLogin: isOpenAtLogin(),
      claudeAccess: isClaudeOn(),
      version: app.getVersion(),
      update: { ...update },
      hotkeyToggle: settings.hotkeyToggle,
      hotkeyQuick: settings.hotkeyQuick,
      dataDir: dataDir(),
      mode: settings.pos.mode,
      displays: sortedDisplays().map((d, i) => ({
        index: i + 1, id: d.id, w: d.size.width, h: d.size.height,
        primary: d.id === screen.getPrimaryDisplay().id,
        current: d.id === findDisplay(settings.pos).id
      }))
    };
  }
  function pushSettings() {
    const ps = publicSettings();
    for (const w of [dock, ...stickyWins.values(), ...liveBoards()]) if (w && !w.isDestroyed()) w.webContents.send('settings', ps);
  }

  function setSetting(key, value) {
    if (key === 'openAtLogin') {
      setOpenAtLogin(!!value);
    } else if (key === 'gameMode') {
      settings.gameMode = !!value; saveSettings(); rebuildTray(); pushSettings(); return;
    } else if (key === 'stayBehind') {
      settings.stayBehind = !!value; saveSettings(); applyOnTop(); rebuildTray(); pushSettings(); return;
    } else if (key === 'theme') {
      settings.theme = normTheme(value); saveSettings(); pushSettings(); return;
    } else if (key === 'customTheme') {
      // özel tema: 4 renk (arka plan, kenar sütunu, not kartı, vurgu); geçersiz değerler yok sayılır
      const cur = settings.customTheme || {}, v = value || {}, next = {};
      for (const k of ['bg', 'side', 'card', 'accent']) { const h = HEX(v[k]) || HEX(cur[k]); if (h) next[k] = h; }
      settings.customTheme = next; saveSettings(); pushSettings(); return;
    } else if (key === 'statusColors') {
      // durum renkleri (Yapılacak, Yapılıyor, Bitti); boş ya da geçersiz renk: varsayılan
      const v = value || {}, next = {};
      for (const k of ['todo', 'doing', 'done']) { const h = HEX(v[k]); if (h) next[k] = h; }
      settings.statusColors = Object.keys(next).length ? next : null; saveSettings(); pushSettings(); return;
    } else if (key === 'notify') {
      setNotify(value); return;
    } else if (key === 'appMode') {
      switchMode(!!value); return;
    } else if (key === 'claudeAccess') {
      setClaudeAccess(!!value); return;
    } else if (key === 'fonts') {
      // sadece bilinen alanlar ve makul değerler kabul edilir
      const f = { ...DEFAULT_SETTINGS.fonts, ...(settings.fonts || {}) };
      const v = value || {};
      if (validFont(v.panelFamily)) f.panelFamily = v.panelFamily.trim();
      if (validFont(v.stickyFamily)) f.stickyFamily = v.stickyFamily.trim();
      if (v.panelSize !== undefined && isFinite(v.panelSize)) f.panelSize = clampSize(v.panelSize);
      if (v.stickySize !== undefined && isFinite(v.stickySize)) f.stickySize = clampSize(v.stickySize);
      settings.fonts = f; saveSettings(); pushSettings(); return;
    } else if (key === 'panelPinned') {
      settings.panelPinned = !!value; saveSettings(); return;
    } else if (key === 'autoHide') {
      settings.autoHide = !!value; saveSettings(); applyLayout();
    } else if (key === 'edge') {
      moveToDisplay(findDisplay(settings.pos), ['left', 'right', 'top'].includes(value) ? value : 'left'); return;
    } else if (key === 'display') {
      const d = screen.getAllDisplays().find(x => x.id === value);
      if (d) moveToDisplay(d, settings.pos.mode === 'float' ? 'left' : settings.pos.mode);
      return;
    }
    rebuildTray(); pushSettings();
  }

  function copyImages(from) {
    try { if (fs.existsSync(from) && norm(from) !== norm(imagesDir())) fs.cpSync(from, imagesDir(), { recursive: true, force: false }); }
    catch (e) { console.error('Resimler kopyalanamadı:', e); }
  }

  async function chooseDataDir() {
    const r = await dialog.showOpenDialog({ title: 'Notların saklanacağı klasörü seç', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return;
    const dir = r.filePaths[0];
    const target = path.join(dir, 'notes.json');
    saveDataNow();
    if (fs.existsSync(target)) {
      const { response } = await dialog.showMessageBox({
        type: 'question', title: 'NomadApp',
        message: 'Bu klasörde zaten notlar var.',
        buttons: ['O klasördeki notları kullan', 'Mevcut notlarımı oraya yaz', 'Vazgeç'], cancelId: 2
      });
      if (response === 2) return;
      settings.dataDir = dir; saveSettings();
      const oldImages = imagesDir();
      settings.dataDir = dir; saveSettings();
      if (response === 0) data = loadData(); else { copyImages(oldImages); saveDataNow(); }
    } else {
      const oldImages = imagesDir();
      settings.dataDir = dir; saveSettings(); copyImages(oldImages); saveDataNow();
    }
    rev = Math.max(rev, data.rev || 0) + 1; data.rev = rev; pending = [];
    broadcast(null);
    closeOrphanStickies();
    pushSettings();
    notify('Notlar artık şurada saklanıyor: ' + dir);
  }

  function doAction(name) {
    if (name === 'openDataDir') { fs.mkdirSync(dataDir(), { recursive: true }); shell.openPath(dataDir()); }
    else if (name === 'openBackups') { fs.mkdirSync(backupDir(), { recursive: true }); shell.openPath(backupDir()); }
    else if (name === 'chooseDataDir') chooseDataDir();
    else if (name === 'identify') identifyDisplays();
    else if (name === 'quick') showQuick();
    else if (name === 'quit') app.quit();
  }

  function registerHotkeys() {
    globalShortcut.unregisterAll();
    const failed = [];
    if (!globalShortcut.register(settings.hotkeyToggle, () => {
      if (isApp()) { toggleApp(); return; }
      if (hidden) setVisible(true);
      raiseDock(); dock.webContents.send('dock:toggle');
    })) failed.push(settings.hotkeyToggle);
    if (!globalShortcut.register(settings.hotkeyQuick, showQuick)) failed.push(settings.hotkeyQuick);
    if (failed.length) notify('Şu kısayollar başka bir uygulamada kullanılıyor: ' + failed.join(', '));
  }

  // ---------- IPC ----------
  ipcMain.handle('data:get', () => data);
  ipcMain.on('data:set', (e, d) => {
    if (!d || !Array.isArray(d.tabs)) return;
    const seen = d.rev || 0;
    pending = pending.filter(p => p.rev > seen);   // panelin gördükleri artık güvende
    pending.forEach(p => { try { p.apply(d); } catch {} });
    const repaired = pending.length > 0;
    d.rev = rev;
    data = d;
    scheduleSave();
    broadcast(repaired ? null : e.sender);           // düzeltme yapıldıysa panel de güncel veriyi alsın
    closeOrphanStickies();
  });

  // ---------- resim IPC ----------
  ipcMain.handle('img:save', async (e, bytes, ext) => {
    try { return await storeImageBuffer(Buffer.from(bytes), ext); } catch (err) { console.error(err); return null; }
  });
  // Panodaki resmi oku → { buf, ext } (yoksa null).
  // Electron 44+: clipboard W3C Clipboard API'sine geçti (read() → ClipboardItem[], hepsi async).
  // Eski sürümlerde çalışırsa diye readImage() yolu da duruyor.
  async function readClipboardImage() {
    if (typeof clipboard.readImage === 'function') {
      const img = clipboard.readImage();
      return img.isEmpty() ? null : { buf: img.toPNG(), ext: 'png' };
    }
    const items = await clipboard.read();
    for (const item of items || []) {
      const type = (item.types || []).find(t => /^image\//i.test(t));
      if (!type) continue;
      const payload = await item.getType(type);
      const buf = Buffer.isBuffer(payload) ? payload
        : payload instanceof ArrayBuffer ? Buffer.from(payload)
        : Buffer.from(await payload.arrayBuffer());
      if (!buf.length) continue;
      // her türü (bmp, dib vb.) PNG'ye çevirerek sakla; çevrilemezse olduğu gibi yaz
      const img = nativeImage.createFromBuffer(buf);
      if (!img.isEmpty()) return { buf: img.toPNG(), ext: 'png' };
      return { buf, ext: type.split('/')[1] };
    }
    return null;
  }
  ipcMain.handle('img:clipboard', async () => {
    try {
      const c = await readClipboardImage();
      return c ? await storeImageBuffer(c.buf, c.ext) : null;
    } catch (err) {
      console.error('Panodan resim okunamadı:', err);
      return null;
    }
  });
  // ekip notuna resim: dosyadan / sürüklemeden (bytes) ya da panodan
  ipcMain.handle('company:img', async (e, bytes, ext) => {
    try { return await addTeamImage(Buffer.from(bytes), ext); } catch (err) { console.error(err); return { error: 'Resim eklenemedi' }; }
  });
  ipcMain.handle('company:imgClipboard', async () => {
    try {
      const c = await readClipboardImage();
      return c ? await addTeamImage(c.buf, c.ext) : null;
    } catch (err) { console.error(err); return { error: 'Resim eklenemedi' }; }
  });
  ipcMain.on('ref:open', (e, src) => openRef({ src }));
  ipcMain.handle('settings:get', () => publicSettings());
  ipcMain.handle('fonts:list', (e, fresh) => systemFonts(!!fresh));
  ipcMain.on('settings:set', (e, k, v) => setSetting(k, v));
  ipcMain.handle('layout:get', () => computeLayout());
  ipcMain.on('action', (e, name) => doAction(name));

  ipcMain.on('dock:ignore', (e, ignore) => {
    if (!dock || drag || dock.isApp) return;
    dock.setIgnoreMouseEvents(!!ignore, { forward: true });
  });
  ipcMain.handle('dock:focus', () => {
    if (!dock) return;
    if (dock.isApp) { if (!dock.isFocused()) dock.focus(); return; }
    setDockFocusable(true);
    dock.focus();
  });
  ipcMain.on('dock:raise', () => raiseDock());   // panel açılınca öne gelsin (arkada kalma açıkken)
  ipcMain.on('dock:release', () => {
    if (!dock || dock.isApp) return;
    if (!dock.isFocused()) { setDockFocusable(false); return; }
    dock.blur();
    setDockFocusable(false);
  });
  ipcMain.on('dock:dragStart', (e, rect) => { if (dock && !dock.isApp) dragStart(rect); });
  ipcMain.on('dock:dragEnd', () => { if (dock && !dock.isApp) dragEnd(); });

  ipcMain.on('quick:add', (e, { tabId, text }) => {
    const t = (text || '').trim();
    if (t) {
      const tab = data.tabs.find(x => x.id === tabId) || data.tabs[0];
      if (tab) {
        const note = { id: Math.random().toString(36).slice(2, 10), text: t, pinned: false, t: Date.now() };
        const tid = tab.id;
        mainChange(d => {
          const target = d.tabs.find(x => x.id === tid) || d.tabs[0];
          if (target && !target.notes.some(n => n.id === note.id)) target.notes.push({ ...note });
        });
        data.active = tid;
        scheduleSave();
        broadcast(null);
      }
    }
    if (quick) quick.hide();
  });
  ipcMain.on('quick:close', () => quick && quick.hide());

  // ---------- başlat ----------
  app.on('second-instance', () => {
    if (isApp()) { showApp(); return; }
    setVisible(true); raiseDock(); dock && dock.webContents.send('dock:toggle');
  });

  app.whenReady().then(() => {
    settings = { ...DEFAULT_SETTINGS, ...readJSON(settingsFile, {}) };
    settings.pos = { ...DEFAULT_SETTINGS.pos, ...(settings.pos || {}) };
    reconcileLogin();
    try { require('electron').powerMonitor.on('shutdown', () => { allowClose = true; startLog('Windows kapanıyor / yeniden başlıyor'); }); } catch {}
    // ilk kurulum: varsayılan klasörde not dosyası yok (taşınmış/bulut klasörüne hiç dokunma)
    let firstRun = false; try { firstRun = !settings.dataDir && !fs.existsSync(notesFile()); } catch {}
    data = loadData();
    rev = data.rev || 0;
    if (firstRun) saveDataNow();   // karşılama notları hemen yazılsın; panel yalnızca ilk açılışta kendiliğinden açılır
    dailyBackup();
    registerProtocol();
    cleanupImages();

    createDock();
    // ilk açılışta paneli bir kez göster: ince rayı fark etmek kolay olmayabilir
    if (firstRun && !isApp()) dock.webContents.once('did-finish-load', () => setTimeout(() => { if (dock && !dock.isDestroyed()) dock.webContents.send('dock:toggle'); }, 1200));
    if (settings.company && settings.company.databaseURL) company.configure(settings.company);
    dataLoaded();   // Google bölümü (İkonlarım, notların Drive'a eşitlenmesi) ancak şimdi başlar
    initUpdater();
    if (isClaudeOn()) {
      startControlServer();
      // açıkça açılmışsa ve exe yeri değiştiyse (ör. geliştirme sürümünden kurulu sürüme geçiş) girdiyi güncelle
      if (settings.claudeAccess === true && claudeEntryStatus() !== 'ok') {
        try { if (installClaudeEntry()) setTimeout(() => dockToast('Claude bağlantısı bu sürüme göre güncellendi. Claude uygulamasını bir kez yeniden başlat.'), 1500); }
        catch (e) { console.error(e); }
      }
    }
    (settings.refs || []).forEach(r => openRef(r));
    (settings.stickies || []).forEach(st => openSticky(st.noteId, st.bounds, st.space));
    (settings.boards || []).forEach(b => { if (b && typeof b.tabId === 'string') openBoard(b.space, b.tabId, b.bounds, { inactive: true, maximized: !!b.maximized }); });

    tray = new Tray(nativeImage.createFromPath(path.join(ASSETS, 'tray.png')));
    updateTrayTip();
    tray.on('click', () => {
      if (isApp()) { showApp(); return; }
      if (hidden) setVisible(true); else { raiseDock(); dock.webContents.send('dock:toggle'); }
    });
    rebuildTray();
    armSnooze();   // susturulmuşken yeniden açıldıysa bitince tepsi tazelensin
    registerHotkeys();
    // hatırlatıcılar: kapalıyken vakti gelenler de açılışta çalsın
    setTimeout(checkReminders, 4000);
    setInterval(checkReminders, 20e3);

    // İmleç konumunu dock'a bildir: fare durduğunda ya da pencereden çıktığında da
    // hover durumu doğru kalsın (yönlendirilen fare olaylarına güvenmiyoruz)
    // Sadece imleç pencerenin içindeyken (ve çıktığı anda bir kez) mesaj gönder:
    // fare başka ekranlarda gezerken panele boşuna iş düşmesin.
    // Fare pencereden uzaktayken (150 px'ten fazla) daha seyrek bakılır.
    let lx = null, ly = null, wasIn = false;
    const NEAR = 150;
    const cursorTick = () => {
      let next = 90;
      try {
        if (!dock || dock.isDestroyed() || dock.isApp || !dock.isVisible()) { next = 500; return; }
        const c = screen.getCursorScreenPoint(), b = dock.getBounds();
        const x = c.x - b.x, y = c.y - b.y;
        const isIn = x >= 0 && y >= 0 && x < b.width && y < b.height;
        if (!isIn && !wasIn) {
          const dx = Math.max(-x, 0, x - b.width), dy = Math.max(-y, 0, y - b.height);
          if (dx > NEAR || dy > NEAR) next = 250;
          return;
        }
        if (isIn && x === lx && y === ly) return;
        if (isIn && !wasIn && !drag && !settings.gameMode && onTop()) { dock.setAlwaysOnTop(true, DOCK_LEVEL); dock.moveTop(); }
        wasIn = isIn; lx = x; ly = y;
        dock.webContents.send('cursor', { x, y, w: b.width, h: b.height });
      } finally { setTimeout(cursorTick, next); }
    };
    cursorTick();

    setInterval(keepOnTop, 1500);

    const relayout = () => { applyLayout(); rebuildTray(); pushSettings(); };
    screen.on('display-added', relayout);
    screen.on('display-removed', relayout);
    screen.on('display-metrics-changed', relayout);
  });

  app.on('before-quit', () => {
    if (!quitting) startLog('kapanıyor' + (update.state === 'ready' ? ` (indirilmiş güncelleme v${update.version} şimdi kurulacak)` : ''));
    try { for (const id of [...company.myLocks.keys()]) company.unlock(id); company.stop(); company.saveCache(); } catch {}
    clearTimeout(refSaveT); clearTimeout(stickySaveT); clearTimeout(boardSaveT);
    if (!quitting) {
      settings.refs = refSnapshot();
      settings.stickies = stickySnapshot();
      settings.boards = boardSnapshot();
      saveSettings();
    }
    quitting = true;
    if (saveTimer) saveDataNow();
  });
  app.on('will-quit', () => { globalShortcut.unregisterAll(); stopControlServer(); });
  app.on('window-all-closed', () => { /* tepside çalışmaya devam et */ });
}
