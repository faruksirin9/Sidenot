// NomadApp — Şirket notları senkronu (Firebase Auth + Realtime Database, REST ve canlı akış)
//
// Veri düzeni (Realtime Database):
//   /team/meta/owner            { uid, email, name }         ilk giren kullanıcı ekip sahibi olur
//   /team/members/{emailKey}    { email, name, addedAt }     sahibin eklediği üyeler (emailKey: küçük harf, '.' → ',')
//   /team/board/tabs/{id}       { name, color, order }
//   /team/board/notes/{id}      { tab, text, pinned, done, col, ord, pos, size, font, bg, ink, images, urgent, who, due, t, by, byUid }
//   /team/board/trash/{id}      silinen not (30 gün): { ...not alanları, tab, tabName, at, delBy }
//   /team/locks/{noteId}        { uid, name, at }            kart kilidi (biri düzenlerken)
//
// İki kullanım şekli:
//   - Kodla (önerilen, hesap gerekmez): veriler /teams/{gizliEkipKodu}/ altında durur. Kodu bilen girer.
//     Ekip kodu SN2: ile başlar ve veritabanı adresi + gizli anahtarı taşır.
//   - Hesapla (eski): Firebase e-posta/şifre girişi, /team/ altında, sahip + üye listesi. Kodu SN1: ile başlar.
//
// Önemli kurallar:
//   - Sadece kullanıcının GERÇEKTEN değiştirdiği not/sekme yazılır (3 yollu karşılaştırma: taban → arayüz).
//     Böylece başkasının o arada yaptığı değişiklik eski bir kayıtla ezilmez.
//   - Bir not, ancak arayüz onu görmüşse ve artık listede yoksa silinir (yeni gelen notlar yanlışlıkla silinmez).
//   - İnternet yoksa yazılacaklar kuyrukta bekler ve bağlantı gelince gönderilir; veriler diskte önbelleklenir.
'use strict';
// Hem masaüstünde (Node / Electron ana süreci) hem telefonda (Android WebView, tarayıcı) çalışır:
// Node'a özgü olan yalnızca olay yayıcı ve Buffer; tarayıcıda küçük karşılıkları kullanılır.
const HAS_NODE = typeof require === 'function' && typeof module !== 'undefined';
const EventEmitter = HAS_NODE ? require('events').EventEmitter : class {
  constructor() { this._ev = {}; }
  on(e, f) { (this._ev[e] = this._ev[e] || []).push(f); return this; }
  off(e, f) { this._ev[e] = (this._ev[e] || []).filter(x => x !== f); return this; }
  removeAllListeners(e) { if (e) delete this._ev[e]; else this._ev = {}; return this; }
  emit(e, ...a) { const l = (this._ev[e] || []).slice(); l.forEach(f => { try { f(...a); } catch (err) { console.error(err); } }); return l.length > 0; }
};
const HAS_BUFFER = typeof Buffer !== 'undefined';
const randomBytes = n => { const b = new Uint8Array(n); globalThis.crypto.getRandomValues(b); return b; };
// base64 yardımcıları: Node'da Buffer döner (masaüstü kodu Buffer bekler), tarayıcıda Uint8Array
function b64FromBytes(u8) {
  if (HAS_BUFFER) return Buffer.from(u8).toString('base64');
  let bin = ''; const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) bin += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
  return btoa(bin);
}
function bytesFromB64(str) {
  if (HAS_BUFFER) return Buffer.from(str, 'base64');
  const bin = atob(str), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const utf8ToB64 = str => (HAS_BUFFER ? Buffer.from(str, 'utf8').toString('base64') : b64FromBytes(new TextEncoder().encode(str)));
const b64ToUtf8 = str => (HAS_BUFFER ? Buffer.from(str, 'base64').toString('utf8') : new TextDecoder().decode(bytesFromB64(str)));
const toBytes = buf => (buf instanceof Uint8Array ? buf : new Uint8Array(buf));

const LOCK_TTL = 75e3;          // bu süre yenilenmeyen kilit sahipsiz sayılır
const LOCK_REFRESH = 25e3;
// Kim çevrimiçi: her bilgisayar kendi kaydını aralıklarla yeniler (yalnızca ekip koduyla kullanımda)
const PRESENCE_EVERY = 30e3, PRESENCE_TTL = 75e3;
const RETRY_MS = [1e3, 2e3, 5e3, 10e3, 20e3, 30e3];

// ekip anahtarı: 24 karakter, tahmin edilemez (144 bit), Firebase anahtarlarında geçerli karakterler
const newTeamKey = () => b64FromBytes(randomBytes(18)).replace(/\+/g, '-').replace(/\//g, '_');
const newDeviceId = () => 'd' + Array.from(randomBytes(8), x => x.toString(16).padStart(2, '0')).join('');
const emailKey = e => String(e || '').trim().toLowerCase().replace(/\./g, ',');
const clone = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Firebase Auth hata kodlarını Türkçe anlat
const AUTH_ERRORS = {
  EMAIL_EXISTS: 'Bu e-postayla zaten bir hesap var. "Giriş yap"ı dene.',
  EMAIL_NOT_FOUND: 'Bu e-postayla bir hesap yok. Önce "Hesap oluştur".',
  TOO_MANY_ATTEMPTS: 'Çok fazla deneme yapıldı, biraz sonra tekrar dene.',
  INVALID_PASSWORD: 'Şifre yanlış.',
  INVALID_LOGIN_CREDENTIALS: 'E-posta ya da şifre yanlış.',
  INVALID_EMAIL: 'E-posta adresi geçersiz.',
  MISSING_PASSWORD: 'Şifre boş olamaz.',
  USER_DISABLED: 'Bu hesap kapatılmış.',
  OPERATION_NOT_ALLOWED: 'Firebase\'de E-posta/Şifre girişi açık değil (Authentication → Sign-in method).',
  CONFIGURATION_NOT_FOUND: 'Firebase\'de Authentication henüz başlatılmamış. Security → Authentication → Get started de, Sign-in method sekmesinde Email/Password\'ı aç.',
  TOO_MANY_ATTEMPTS_TRY_LATER: 'Çok fazla deneme yapıldı, biraz sonra tekrar dene.',
  API_KEY_INVALID: 'Firebase API anahtarı geçersiz. Bağlantı ayarını kontrol et.'
};
function authError(code) {
  const c = String(code || '');
  if (c.startsWith('WEAK_PASSWORD')) return 'Şifre en az 6 karakter olmalı.';
  for (const k of Object.keys(AUTH_ERRORS)) if (c.startsWith(k)) return AUTH_ERRORS[k];
  return 'Giriş yapılamadı: ' + c;
}
const userErr = msg => Object.assign(new Error(msg), { userError: true });
// Firebase kimlik jetonunun (JWT) içindeki bilgiler: e-posta doğrulandı mı vb.
function jwtClaims(tok) {
  try { const p = String(tok).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'); return JSON.parse(b64ToUtf8(p + '==='.slice((p.length + 3) % 4))) || {}; }
  catch { return {}; }
}

// Firebase konsolundan kopyalanan firebaseConfig ya da ekip bağlantı kodundan apiKey + databaseURL çıkar
function parseConnection(text) {
  const t = String(text || '').trim();
  if (!t) return null;
  const sn = /^SN([12]):\s*(\S+)/.exec(t);
  if (sn) {
    try {
      const o = JSON.parse(b64ToUtf8(sn[2]));
      if (sn[1] === '2' && o.u && o.t && /^[A-Za-z0-9_-]{20,}$/.test(o.t)) return { databaseURL: String(o.u).replace(/\/+$/, ''), team: o.t };
      if (sn[1] === '1' && o.k && o.u) return { apiKey: o.k, databaseURL: o.u };
    } catch {}
    return null;
  }
  const key = /apiKey\s*["']?\s*:\s*["']([^"']+)["']/.exec(t);
  // databaseURL satırı yoksa (uygulama veritabanından önce eklendiyse olur) yapıştırılan metindeki veritabanı adresini kullan
  const url = /databaseURL\s*["']?\s*:\s*["']([^"']+)["']/.exec(t)
    || /(https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:firebasedatabase\.app|firebaseio\.com))/i.exec(t);
  if (url) return { ...(key ? { apiKey: key[1] } : {}), databaseURL: url[1].replace(/\/+$/, '') };
  return null;
}
function connectionCode({ apiKey, databaseURL, team }) {
  if (team) return 'SN2:' + utf8ToB64(JSON.stringify({ u: databaseURL, t: team }));
  return 'SN1:' + utf8ToB64(JSON.stringify({ k: apiKey, u: databaseURL }));
}

// nota özel görünüm (yazı tipi, not rengi, yazı rengi): yalnızca geçerli değerler gider/gelir
const STYLE = ['font', 'bg', 'ink'];
// ek alanlar: acil işareti, kim yapıyor (ad), son tarih (zaman). Yoksa null.
const EXTRA = {
  urgent: v => (v === true ? true : null),
  who: v => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 40) : null),
  due: v => (typeof v === 'number' && isFinite(v) && v > 0 ? Math.round(v) : null),
  // 2.0: uygulama penceresinde kartın sütunundaki (sekmesindeki) sırası
  pos: v => (typeof v === 'number' && isFinite(v) ? Math.round(v * 1000) / 1000 : null)
};
const extraKeys = n => { const o = {}; for (const [k, f] of Object.entries(EXTRA)) o[k] = f(n && n[k]); return o; };
const extraOf = n => { const o = {}; for (const [k, f] of Object.entries(EXTRA)) { const v = f(n && n[k]); if (v !== null) o[k] = v; } return o; };
// şablon: hazır maddeli not (ekipte ortak)
const tplEntry = e => ({ id: String(e.id), name: String(e.name || 'Şablon').slice(0, 40), text: String(e.text || '').slice(0, 20000), ...styleOf(e) });
// @bahsetme: ekip listesindeki ad (tamamı ya da tek ise ilk kelimesi) "@" ile yazılmışsa
const normName = s => String(s || '').toLocaleLowerCase('tr').replace(/ı/g, 'i').trim();
function mentionsIn(text, roster) {
  const t = normName(text);
  if (t.indexOf('@') < 0) return [];
  const firsts = {};
  for (const m of roster) { const f = normName(m.name).split(/\s+/)[0]; if (f) firsts[f] = (firsts[f] || 0) + 1; }
  const hit = name => {
    if (!name) return false;
    let i = -1;
    while ((i = t.indexOf('@' + name, i + 1)) >= 0) {
      const before = i ? t[i - 1] : ' ', after = t[i + 1 + name.length] || ' ';
      if (/[\s(\[{,;:!?]/.test(before) && !/[\p{L}\p{N}_]/u.test(after)) return true;
    }
    return false;
  };
  const out = [];
  for (const m of roster) {
    const full = normName(m.name), first = full.split(/\s+/)[0];
    if (hit(full) || (first && firsts[first] === 1 && hit(first))) out.push(...(m.uids || [m.uid]));
  }
  return out;
}
const firstLineOf = t => (String(t || '').split('\n').map(l => l.replace(/^\s*\[[ xX]\]\s?/, '').trim()).find(Boolean) || 'Not').slice(0, 80);
// çöp kutusu: silinen not 30 gün herkesin geri getirebileceği yerde durur
const TRASH_DAYS = 30;
const trashEntry = e => ({
  id: String(e.id), text: String(e.text || ''), pinned: !!e.pinned, t: Number(e.t) || 0, ...(e.done === true ? { done: true } : {}),
  ...(imagesOf(e.images).length ? { images: imagesOf(e.images) } : {}), ...styleOf(e), ...extraOf(e),
  tab: String(e.tab || ''), tabName: String(e.tabName || '').slice(0, 40), at: Number(e.at) || Date.now(), delBy: String(e.delBy || '').slice(0, 40)
});
const cleanStyle = (k, v) => {
  if (typeof v !== 'string') return null;
  if (k === 'font') { const f = v.replace(/[\u0000-\u001f"'\\;{}<>]/g, '').trim().slice(0, 80); return f || null; }
  return /^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : null;
};
const styleKeys = n => { const o = {}; STYLE.forEach(k => { o[k] = cleanStyle(k, n && n[k]); }); return o; };
// nottaki resimler: sunucuda "ad1|ad2" diye tek yazı olarak durur (dizi yerine: Firebase dizileri nesneye çevirebiliyor)
const IMG_NAME = /^[a-z0-9-]{1,48}\.(png|jpe?g|webp|gif|bmp)$/i;
const imagesOf = v => {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split('|') : [];
  return list.filter(x => typeof x === 'string' && IMG_NAME.test(x)).slice(0, 40);
};
const imagesStr = v => imagesOf(v).join('|') || null;
// pano: kartın yerleştirildiği sütun ("doing" / "done"; yoksa Yapılacak) ve o sütundaki sırası
const colOf = v => (v === 'doing' || v === 'done' ? v : null);
const ordOf = v => (typeof v === 'number' && isFinite(v) ? Math.round(v * 1000) / 1000 : null);
const styleOf = n => { const o = {}; STYLE.forEach(k => { const v = cleanStyle(k, n && n[k]); if (v) o[k] = v; }); return o; };

// ikon durum adımları, sırasıyla
// revise: adım değil işaret (revize geldi); açıkken ikonun durumu "Revize geldi"
const ICON_STEPS = ['ref', 'started', 'drawn', 'painted', 'ingame', 'revise'];

class CompanySync extends EventEmitter {
  // store: { loadAuth, saveAuth, clearAuth, loadCache, saveCache }
  // endpoints: testlerde sahte sunucu adresleri verilir
  constructor({ store, endpoints = {}, fetchImpl, deniedRetryMs = 15e3, presenceEveryMs = PRESENCE_EVERY, presenceTtlMs = PRESENCE_TTL } = {}) {
    super();
    this.deniedRetryMs = deniedRetryMs;
    this.presenceEvery = presenceEveryMs; this.presenceTtl = presenceTtlMs;
    this.presenceSeen = {};   // "uid:at" → yerelde ilk görüldüğü an (bilgisayar saatleri farklı olabilir)
    this.inboxSeen = new Set();   // işlenen gelen kutusu mesajları
    this.mentionQ = new Map();    // not id → { before, timer }: yazma bitince bahsedilenlere haber ver
    this.histAt = new Map();      // not id → son geçmiş kaydı (çok sık kaydedilmesin)
    this.lastIconsSig = null;
    this.presenceT = null; this.presenceTick = null; this.lastPresenceSig = '';
    this.store = store;
    this.fetch = fetchImpl || ((...a) => fetch(...a));
    this.ep = {
      identity: endpoints.identity || 'https://identitytoolkit.googleapis.com/v1',
      token: endpoints.token || 'https://securetoken.googleapis.com/v1'
    };
    this.cfg = null;          // { apiKey, databaseURL }
    this.auth = null;         // { uid, email, name, idToken, refreshToken, expiresAt }
    this.status = 'unconfigured';
    this.statusDetail = '';
    this.mirror = {};         // /team ağacının yerel kopyası
    this.lockSeen = {};       // noteId → kilit olayının yerelde görüldüğü zaman
    this.base = { tabs: {}, notes: {} };   // arayüze en son gönderilen hal
    this.ver = 0;                          // arayüze her veri gönderişte artar
    this.bases = new Map();                // sürüm → o sürümde arayüzün bildiği hal (son 30)
    this.seen = { tabs: new Set(), notes: new Set() };
    this.pending = {};        // "board/notes/x": değer | null  → gönderilemeyen yazmalar
    this.myLocks = new Map(); // noteId → yenileme zamanlayıcısı
    this.stream = null;
    this.gen = 0;             // her bağlantı denemesinde artar; eski akışlar kendini kapatır
    this.retry = 0;
    this.flushT = null;
    const cache = store && store.loadCache && store.loadCache();
    if (cache && cache.mirror) { this.mirror = cache.mirror; this.pending = cache.pending || {}; }
  }

  // ---------- durum ----------
  setStatus(s, detail = '') {
    if (this.status === s && this.statusDetail === detail) return;
    this.status = s; this.statusDetail = detail;
    this.emit('status', this.publicStatus());
  }
  publicStatus() {
    const owner = this.mirror.meta && this.mirror.meta.owner;
    return {
      status: this.status, detail: this.statusDetail, configured: !!this.cfg,
      user: this.auth ? { uid: this.auth.uid, email: this.auth.email || '', name: this.auth.name } : null,
      keyMode: this.keyMode(),
      isOwner: !!(this.auth && owner && owner.uid === this.auth.uid),
      owner: owner ? { email: owner.email, name: owner.name } : null,
      pending: Object.keys(this.pending).length,
      verified: this.verified(),
      loaded: this.status === 'online' || Object.keys(this.mirror || {}).length > 0
    };
  }

  configure(cfg) {
    const changed = !this.cfg || !cfg || this.cfg.apiKey !== cfg.apiKey || this.cfg.databaseURL !== cfg.databaseURL || this.cfg.team !== cfg.team;
    this.cfg = cfg ? { apiKey: cfg.apiKey, databaseURL: String(cfg.databaseURL).replace(/\/+$/, ''), ...(cfg.team ? { team: cfg.team } : {}) } : null;
    if (changed && this.auth) { this.stop(); this.auth = null; }
    if (changed) { this.mirror = {}; this.pending = {}; this.base = { tabs: {}, notes: {} }; this.saveCache(); }
    if (!this.cfg) { this.stop(); this.setStatus('unconfigured'); return; }
    if (!this.auth) this.auth = (this.store && this.store.loadAuth && this.store.loadAuth()) || null;
    // kayıtlı oturum diğer kullanım şekline aitse kullanma (kodla ↔ hesapla)
    if (this.auth && !!this.auth.keyMode !== this.keyMode()) this.auth = null;
    if (this.auth) this.start(); else this.setStatus('signedOut');
  }
  keyMode() { return !!(this.cfg && this.cfg.team); }
  // Kodla kullanım: hesap yok, sadece ad. Cihaza özel kimlik kilitlerde "ben miyim" ayrımı için.
  async join(name) {
    if (!this.keyMode()) throw userErr('Önce ekip kodunu yapıştır.');
    const nm = String(name || '').trim().slice(0, 40);
    if (!nm) throw userErr('Adını yaz; notlarda görünecek.');
    const prev = this.store && this.store.loadAuth && this.store.loadAuth();
    this.auth = { keyMode: true, uid: (prev && prev.keyMode && prev.uid) || newDeviceId(), name: nm, email: '' };
    this.store && this.store.saveAuth && this.store.saveAuth(this.auth);
    await this.start();
    return this.publicStatus();
  }

  // ---------- kimlik ----------
  async authPost(url, body, form = false) {
    let res;
    try {
      res = await this.fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json' },
        body: form ? new URLSearchParams(body).toString() : JSON.stringify(body)
      });
    } catch (e) { throw Object.assign(userErr('İnternete ulaşılamadı. Bağlantını kontrol et.'), { network: true }); }
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw userErr(authError(j.error && j.error.message));
    return j;
  }
  setAuthFrom(j, name) {
    this.auth = {
      uid: j.localId || j.user_id, email: (j.email || (this.auth && this.auth.email) || '').toLowerCase(),
      name: name || j.displayName || (this.auth && this.auth.name) || '',
      idToken: j.idToken || j.id_token, refreshToken: j.refreshToken || j.refresh_token,
      expiresAt: Date.now() + (Number(j.expiresIn || j.expires_in || 3600) - 120) * 1000
    };
    if (!this.auth.name) this.auth.name = this.auth.email.split('@')[0];
    this.store && this.store.saveAuth && this.store.saveAuth(this.auth);
  }
  async signUp(email, password, name) {
    if (!this.cfg) throw userErr('Önce ekip bağlantısını ayarla.');
    const j = await this.authPost(`${this.ep.identity}/accounts:signUp?key=${encodeURIComponent(this.cfg.apiKey)}`,
      { email, password, returnSecureToken: true });
    const nm = String(name || '').trim() || email.split('@')[0];
    try {
      await this.authPost(`${this.ep.identity}/accounts:update?key=${encodeURIComponent(this.cfg.apiKey)}`,
        { idToken: j.idToken, displayName: nm, returnSecureToken: false });
    } catch {}
    this.setAuthFrom(j, nm);
    // ekip üyeleri e-postalarını doğrulamalı (başkası senin adresinle hesap açıp ekibe giremesin)
    await this.sendVerification().catch(() => {});
    await this.start();
    return this.publicStatus();
  }
  verified() { return !!(this.auth && (this.auth.keyMode || jwtClaims(this.auth.idToken).email_verified)); }
  async sendVerification() {
    if (!this.auth) throw userErr('Giriş yapılmamış.');
    await this.authPost(`${this.ep.identity}/accounts:sendOobCode?key=${encodeURIComponent(this.cfg.apiKey)}`,
      { requestType: 'VERIFY_EMAIL', idToken: await this.token() });
    return true;
  }
  async resetPassword(email) {
    if (!this.cfg) throw userErr('Önce ekip bağlantısını ayarla.');
    const e = String(email || '').trim();
    if (!e) throw userErr('Önce e-postanı yaz.');
    await this.authPost(`${this.ep.identity}/accounts:sendOobCode?key=${encodeURIComponent(this.cfg.apiKey)}`,
      { requestType: 'PASSWORD_RESET', email: e });
    return true;
  }
  // "Doğruladım" denince: jetonu yenile (doğrulama bilgisi yeni jetonda gelir) ve hemen tekrar bağlan
  retryNow() {
    if (!this.auth) return this.publicStatus();
    this.auth.expiresAt = 0; this.deniedOnce = false;
    this.start();
    return this.publicStatus();
  }
  async signIn(email, password) {
    if (!this.cfg) throw userErr('Önce ekip bağlantısını ayarla.');
    const j = await this.authPost(`${this.ep.identity}/accounts:signInWithPassword?key=${encodeURIComponent(this.cfg.apiKey)}`,
      { email, password, returnSecureToken: true });
    this.setAuthFrom(j, j.displayName);
    await this.start();
    return this.publicStatus();
  }
  signOut() {
    for (const id of [...this.myLocks.keys()]) this.unlock(id);
    this.stopPresence(true);
    this.stop();
    this.auth = null; this.mirror = {}; this.pending = {}; this.base = { tabs: {}, notes: {} };
    this.store && this.store.clearAuth && this.store.clearAuth();
    this.saveCache();
    this.lastDataSig = this.lastLocksSig = null;
    this.emit('data', this.uiState());
    this.setStatus(this.cfg ? 'signedOut' : 'unconfigured');
  }
  setName(name) {
    if (!this.auth) return;
    this.auth.name = String(name || '').trim() || this.auth.name;
    this.store && this.store.saveAuth && this.store.saveAuth(this.auth);
    this.emit('status', this.publicStatus());
    this.beat();
  }
  async token() {
    if (!this.auth) throw userErr('Giriş yapılmamış.');
    if (this.auth.keyMode) return null;   // kodla kullanımda jeton yok
    if (Date.now() < this.auth.expiresAt) return this.auth.idToken;
    const j = await this.authPost(`${this.ep.token}/token?key=${encodeURIComponent(this.cfg.apiKey)}`,
      { grant_type: 'refresh_token', refresh_token: this.auth.refreshToken }, true);
    this.setAuthFrom(j);
    return this.auth.idToken;
  }

  // ---------- REST ----------
  url(path, tok, extra = '') {
    const root = this.keyMode() ? `teams/${this.cfg.team}` : 'team';
    const q = [tok ? 'auth=' + encodeURIComponent(tok) : '', extra.replace(/^&/, '')].filter(Boolean).join('&');
    return `${this.cfg.databaseURL}/${root}${path ? '/' + path : ''}.json${q ? '?' + q : ''}`;
  }
  // ---------- ekip resimleri ----------
  // Resimler panonun dışında, ayrı bir yolda durur (teams/{kod}_img): canlı akış onları taşımasın,
  // her açılışta hepsi inmesin. Her kişi bir resmi yalnızca bir kez indirir (yerelde saklanır).
  canImages() { return !!(this.cfg && this.keyMode() && this.auth); }
  // ---------- ikonlar (sanatçıyla çalışma) ----------
  // icons/{id} = { group, row, name, nameTr, asset, desc, note, sheetState, driveLink, steps:{ref,started,drawn,painted,ingame,revise},
  //               stepBy:{adım:{by,byUid,at}} (kim, ne zaman işaretledi: bildirim için),
  //               preview, shot, refs:"a|b", imgNames:{resim adı (. yerine ,): görünen ad}, files:{fid:{name,v,size,type,img,by,at}}, t, by }
  // iconChat/{id}/{mid} = { text, images:"a|b", by, byUid, at }
  // Dosyaların kendisi canlı akışın dışında: teams/{kod}_files/{fid} = { d: base64, type, name }
  // iconGroups/{anahtar} = { name, color, by, at }   alt kategori (grup) rengi; ekipte ortak
  static groupKey(name) { return 'g' + Array.from(new TextEncoder().encode(String(name))).map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 240); }
  iconGroupColors() {
    const out = {};
    for (const v of Object.values(this.mirror.iconGroups || {})) if (v && typeof v === 'object' && typeof v.name === 'string' && /^#[0-9A-Fa-f]{6}$/.test(v.color || '')) out[v.name] = v.color.toUpperCase();
    return out;
  }
  iconGroupColor(name, color) {
    name = String(name || '').trim();
    if (!this.auth || !name || name.length > 80 || (color && !/^#[0-9A-Fa-f]{6}$/.test(color))) return false;
    this.setPending(`iconGroups/${CompanySync.groupKey(name)}`, color ? { name, color: color.toUpperCase(), by: this.auth.name || '', at: Date.now() } : null);
    this.afterLocal();
    return true;
  }
  iconsState() {
    const raw = this.mirror.icons || {}, chat = this.mirror.iconChat || {}, gcol = this.iconGroupColors();
    const list = [];
    for (const [id, v] of Object.entries(raw)) {
      if (!v || typeof v !== 'object') continue;
      const files = Object.entries(v.files || {}).filter(([, f]) => f && typeof f === 'object')
        .map(([fid, f]) => ({ id: fid, name: String(f.name || 'dosya'), v: Number(f.v) || 1, size: Number(f.size) || 0, type: String(f.type || ''), img: IMG_NAME.test(f.img || '') ? f.img : '', by: String(f.by || ''), byUid: String(f.byUid || ''), at: Number(f.at) || 0 }))
        .sort((a, b) => a.at - b.at);
      const msgs = Object.entries(chat[id] || {}).filter(([, m]) => m && typeof m === 'object')
        .map(([mid, m]) => ({ id: mid, text: String(m.text || ''), images: imagesOf(m.images), by: String(m.by || ''), byUid: String(m.byUid || ''), at: Number(m.at) || 0 }))
        .sort((a, b) => a.at - b.at);
      const st = v.steps || {}, sb = v.stepBy || {};
      const steps = {}, stepBy = {};
      for (const k of ICON_STEPS) {
        steps[k] = st[k] === true;
        const r = sb[k];
        if (steps[k] && r && typeof r === 'object' && Number(r.at)) stepBy[k] = { by: String(r.by || ''), byUid: String(r.byUid || ''), at: Number(r.at) };
      }
      // eski içe aktarmalar boş alanları "undefined" yazısı olarak kaydetmişti: boş say
      const txt = x => (x == null || x === 'undefined' ? '' : String(x));
      const refs = imagesOf(v.refs), imgNames = {};
      for (const n of refs) { const s = (v.imgNames || {})[n.replace(/\./g, ',')]; if (typeof s === 'string' && s) imgNames[n] = s.slice(0, 60); }
      list.push({
        id, group: txt(v.group) || 'Diğer', groupColor: gcol[txt(v.group) || 'Diğer'] || '', row: txt(v.row), name: txt(v.name), nameTr: txt(v.nameTr),
        asset: txt(v.asset), desc: txt(v.desc), note: txt(v.note), sheetState: txt(v.sheetState), driveLink: txt(v.driveLink),
        steps, stepBy,
        preview: IMG_NAME.test(v.preview || '') ? v.preview : '', shot: IMG_NAME.test(v.shot || '') ? v.shot : '', refs, imgNames,
        files, chat: msgs, ord: Number(v.ord) || 0, t: Number(v.t) || 0, by: String(v.by || '')
      });
    }
    return list.sort((a, b) => (a.group.localeCompare(b.group, 'tr')) || (a.ord - b.ord) || a.row.localeCompare(b.row));
  }
  emitIcons(force) {
    const list = this.iconsState(), trash = this.iconTrashState();
    const sig = JSON.stringify([list, trash]);
    if (!force && sig === this.lastIconsSig) return;
    this.lastIconsSig = sig;
    this.emit('icons', list, trash);
  }
  iconSafeId(id) { return typeof id === 'string' && /^[\w-]{1,64}$/.test(id); }
  // yeni dosya adı: Windows'ta geçersiz karakterler atılır, uzantı eskisi kalır (dosya türü değişmesin). Boşsa ''.
  static fileNameLike(s, old) {
    const m = /\.[a-z0-9]{1,8}$/i.exec(String(old || '')), ext = m ? m[0] : '';
    let b = String(s || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim();
    if (ext && b.toLowerCase().endsWith(ext.toLowerCase())) b = b.slice(0, -ext.length);
    b = b.slice(0, 80 - ext.length).replace(/[. ]+$/, '');
    return b ? b + ext : '';
  }
  // alan alan yazılır: iki kişi aynı ikonun farklı alanlarını değiştirse ikisi de kalır
  iconPatch(id, fields, opts = {}) {
    if (!this.auth || !this.iconSafeId(id) || !fields || typeof fields !== 'object') return false;
    if (!opts.create && !this.iconExists(id)) return false;   // yeni ikon yalnız create ile
    const ALLOWED = ['group', 'row', 'name', 'nameTr', 'asset', 'desc', 'note', 'sheetState', 'driveLink', 'preview', 'shot', 'refs', 'ord'];
    for (const [k, v] of Object.entries(fields)) {
      if (v === undefined) continue;   // verilmeyen alan: dokunma ("undefined" yazısı kaydetme)
      if (k === 'steps' && v && typeof v === 'object') {
        // "Geri al": adımın eski kaydı (kim, ne zaman) aynen döner, yeniden bildirim gitmez
        const keep = fields.stepBy && typeof fields.stepBy === 'object' ? fields.stepBy : {};
        const oldRec = r => (r && typeof r === 'object' && Number(r.at) > 0 ? { by: String(r.by || '').slice(0, 80), byUid: String(r.byUid || '').slice(0, 128), at: Number(r.at) } : null);
        for (const s of ICON_STEPS) {
          if (!(s in v)) continue;
          const on = v[s] === true;
          this.setPending(`icons/${id}/steps/${s}`, on ? true : null);
          // içe aktarma gibi toplu işlerde kimse adına bildirim üretme
          const old = on ? oldRec(keep[s]) : null;
          this.setPending(`icons/${id}/stepBy/${s}`, on ? (old || (!opts.quiet ? { by: this.auth.name || '', byUid: this.auth.uid, at: Date.now() } : null)) : null);
        }
        continue;
      }
      // görselin / final dosyanın görünen adı (dosyanın kendisi ve uzantısı değişmez)
      if (k === 'imgNames' && v && typeof v === 'object') {
        for (const [n, s] of Object.entries(v)) if (IMG_NAME.test(n)) this.setPending(`icons/${id}/imgNames/${n.replace(/\./g, ',')}`, String(s || '').trim().slice(0, 60) || null);
        continue;
      }
      if (k === 'fileNames' && v && typeof v === 'object') {
        const files = ((this.mirror.icons || {})[id] || {}).files || {};
        for (const [fid, s] of Object.entries(v)) {
          const old = this.iconSafeId(fid) && files[fid], nm = old && typeof old === 'object' ? CompanySync.fileNameLike(s, old.name) : '';
          if (nm) this.setPending(`icons/${id}/files/${fid}/name`, nm);
        }
        continue;
      }
      if (k === 'refs') { this.setPending(`icons/${id}/refs`, imagesStr(v)); continue; }
      if (!ALLOWED.includes(k)) continue;
      this.setPending(`icons/${id}/${k}`, v === null || v === '' ? null : (typeof v === 'number' ? v : String(v).slice(0, 20000)));
    }
    this.setPending(`icons/${id}/t`, Date.now());
    this.setPending(`icons/${id}/by`, this.auth.name || '');
    this.afterLocal();
    return true;
  }
  // ---------- ikon çöp kutusu ----------
  // Silinen ikon teams/{kod}/iconTrash/{id} altına taşınır (tek istekte; yazışması iconChat'te kalır) ve 30 gün durur.
  // Ekipte herkes görür, geri getirebilir ya da kalıcı silebilir. Eski sürümler iconTrash'i bilmez: onlarda ikon yalnızca kaybolur.
  iconDelete(id) {
    if (!this.auth || !this.iconSafeId(id)) return false;
    const v = (this.mirror.icons || {})[id];
    if (!v || typeof v !== 'object') return false;
    this.setPending(`iconTrash/${id}`, { ...clone(v), delAt: Date.now(), delBy: this.auth.name || 'Biri', delByUid: this.auth.uid });
    this.setPending(`icons/${id}`, null);
    this.afterLocal();
    return true;
  }
  iconRestore(id) {
    if (!this.auth || !this.iconSafeId(id)) return false;
    const v = (this.mirror.iconTrash || {})[id];
    if (!v || typeof v !== 'object') return false;
    const { delAt, delBy, delByUid, ...rec } = clone(v);
    this.setPending(`icons/${id}`, rec);
    this.setPending(`iconTrash/${id}`, null);
    this.afterLocal();
    return true;
  }
  // kalıcı sil: kayıt ve yazışması gider; dosyalarının kimlikleri döner (baytları main siler)
  iconPurge(id) {
    if (!this.auth || !this.iconSafeId(id)) return null;
    const v = (this.mirror.iconTrash || {})[id];
    if (!v || typeof v !== 'object') return null;
    const fids = Object.keys(v.files || {}).filter(f => this.iconSafeId(f));
    this.setPending(`iconTrash/${id}`, null);
    this.setPending(`iconChat/${id}`, null);
    this.afterLocal();
    return fids;
  }
  iconTrashExpired(days = 30) {
    const cut = Date.now() - days * 864e5;
    return Object.entries(this.mirror.iconTrash || {}).filter(([id, v]) => this.iconSafeId(id) && v && typeof v === 'object' && Number(v.delAt) > 0 && Number(v.delAt) < cut).map(([id]) => id);
  }
  iconTrashState() {
    const raw = this.mirror.iconTrash || {}, chat = this.mirror.iconChat || {};
    const txt = x => (x == null || x === 'undefined' ? '' : String(x));
    return Object.entries(raw).filter(([id, v]) => this.iconSafeId(id) && v && typeof v === 'object').map(([id, v]) => ({
      id, group: txt(v.group) || 'Diğer', row: txt(v.row), name: txt(v.name), nameTr: txt(v.nameTr),
      preview: IMG_NAME.test(v.preview || '') ? v.preview : '', shot: IMG_NAME.test(v.shot || '') ? v.shot : '',
      files: Object.values(v.files || {}).filter(f => f && typeof f === 'object').length,
      chat: Object.values(chat[id] || {}).filter(m => m && typeof m === 'object').length,
      delAt: Number(v.delAt) || 0, delBy: txt(v.delBy).slice(0, 80), delByUid: txt(v.delByUid).slice(0, 128)
    })).sort((a, b) => b.delAt - a.delAt);
  }
  // silinmiş (çöpteki ya da kalıcı silinmiş) ikona yazılmasın: yoksa yalnız o alandan oluşan hayalet ikon doğar
  iconExists(id) { const v = (this.mirror.icons || {})[id]; return !!(v && typeof v === 'object'); }
  iconChatAdd(id, text, images) {
    if (!this.auth || !this.iconSafeId(id) || !this.iconExists(id)) return false;
    const mid = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    this.setPending(`iconChat/${id}/${mid}`, { text: String(text || '').slice(0, 5000), images: imagesStr(images), by: this.auth.name || 'Biri', byUid: this.auth.uid, at: Date.now() });
    this.setPending(`icons/${id}/t`, Date.now());
    this.afterLocal();
    return true;
  }
  // Yalnızca kendi mesajını silebilirsin (yanlış giden mesaj). Silmek ikonun "son hareket"ini değiştirmez.
  iconChatDelete(id, mid) {
    if (!this.auth || !this.iconSafeId(id) || !this.iconSafeId(mid)) return false;
    const m = ((this.mirror.iconChat || {})[id] || {})[mid];
    // kendi mesajım: bu cihazdan ya da aynı adla bağlı öbür cihazımdan (aynı ad = aynı hesap)
    const own = m && typeof m === 'object' && (m.byUid === this.auth.uid || (!!normName(this.auth.name) && normName(m.by) === normName(this.auth.name)));
    if (!own) return false;
    this.setPending(`iconChat/${id}/${mid}`, null);
    this.afterLocal();
    return true;
  }
  // "Geri al": silinen kendi mesajını aynı kimlik ve zamanla geri yazar (yeniden bildirim gitmez)
  iconChatRestore(id, m) {
    if (!this.auth || !this.iconSafeId(id) || !m || typeof m !== 'object' || !this.iconSafeId(m.id)) return false;
    if (!this.iconsState().some(x => x.id === id)) return false;   // ikon bu arada silindiyse geri getirme
    this.setPending(`iconChat/${id}/${m.id}`, { text: String(m.text || '').slice(0, 5000), images: imagesStr(m.images), by: this.auth.name || 'Biri', byUid: this.auth.uid, at: Number(m.at) || Date.now() });
    this.afterLocal();
    return true;
  }
  // Yanlış yüklenen final dosya: kaydı herkesten hemen kalkar (baytları main, "Geri al" süresi geçince siler).
  // Ekipte herkes silebilir; silmek ikonun "son hareket"ini değiştirmez. Geri almak için silinen kaydı döndürür.
  iconFileDelete(id, fid) {
    if (!this.auth || !this.iconSafeId(id) || !this.iconSafeId(fid) || !this.iconExists(id)) return null;
    const ic = this.iconsState().find(x => x.id === id), f = ic && ic.files.find(x => x.id === fid);
    if (!f) return null;
    this.setPending(`icons/${id}/files/${fid}`, null);
    this.afterLocal();
    return f;
  }
  // "Geri al": silinen kaydı aynı sürüm, yükleyen ve zamanla geri yazar (yeniden bildirim gitmez)
  iconFileRestore(id, f) {
    if (!this.auth || !this.iconSafeId(id) || !f || typeof f !== 'object' || !this.iconSafeId(f.id)) return false;
    if (!this.iconsState().some(x => x.id === id)) return false;   // ikon bu arada silindiyse geri getirme
    this.setPending(`icons/${id}/files/${f.id}`, {
      name: String(f.name || 'dosya').slice(0, 80), v: Number(f.v) || 1, size: Number(f.size) || 0, type: String(f.type || '').slice(0, 100),
      ...(IMG_NAME.test(f.img || '') ? { img: f.img } : {}),
      by: String(f.by || '').slice(0, 80), byUid: String(f.byUid || '').slice(0, 128), at: Number(f.at) || Date.now()
    });
    this.afterLocal();
    return true;
  }
  iconFileMeta(id, fid, meta) {
    if (!this.auth || !this.iconSafeId(id) || !this.iconSafeId(fid) || !this.iconExists(id)) return false;
    this.setPending(`icons/${id}/files/${fid}`, meta ? { ...meta, by: this.auth.name || '', byUid: this.auth.uid, at: Date.now() } : null);
    this.setPending(`icons/${id}/t`, Date.now());
    this.afterLocal();
    return true;
  }
  // Firebase tek istekte bir yolun hem kendisini hem altını kabul etmez: bekleyenleri birleştir
  setPending(path, v) {
    for (const k of Object.keys(this.pending)) if (k.startsWith(path + '/')) delete this.pending[k];
    for (const k of Object.keys(this.pending)) {
      if (!path.startsWith(k + '/')) continue;
      const anc = this.pending[k];
      if (anc && typeof anc === 'object') this.pending[k] = CompanySync.setAt(clone(anc), path.slice(k.length + 1), clone(v));
      else delete this.pending[k];
      if (k in this.pending) { this.mirror = CompanySync.setAt(this.mirror, path, clone(v)); return; }
    }
    this.pending[path] = v;
    this.mirror = CompanySync.setAt(this.mirror, path, clone(v));
  }
  afterLocal() { this.saveCacheSoon(); this.flushSoon(150); this.emitIcons(); }
  fileUrl(fid, tok) {
    const root = this.keyMode() ? `teams/${this.cfg.team}_files` : 'team_files';
    return `${this.cfg.databaseURL}/${root}/${fid}.json${tok ? '?auth=' + encodeURIComponent(tok) : ''}`;
  }
  async fileRest(method, fid, body) {
    if (!this.auth || !this.iconSafeId(fid)) return { ok: false };
    for (let attempt = 0; attempt < 2; attempt++) {
      const tok = await this.token();
      const res = await this.fetch(this.fileUrl(fid, tok), { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
      if (res.status === 401 && attempt === 0) { this.auth.expiresAt = 0; continue; }
      const text = await res.text();
      let json = null; try { json = text ? JSON.parse(text) : null; } catch {}
      return { ok: res.ok, json };
    }
    return { ok: false };
  }
  async putFile(fid, buf, type, name) {
    try { const r = await this.fileRest('PUT', fid, { d: b64FromBytes(toBytes(buf)), type: String(type || ''), name: String(name || '') }); return !!r.ok; }
    catch { return false; }
  }
  async getFile(fid) {
    try { const r = await this.fileRest('GET', fid); return r.ok && r.json && typeof r.json.d === 'string' ? bytesFromB64(r.json.d) : null; }
    catch { return null; }
  }
  async deleteFile(fid) {
    try { const r = await this.fileRest('DELETE', fid); return !!r.ok; }
    catch { return false; }
  }

  // ---------- ekip listesi, gelen kutusu (@bahsetme, ekrana yapışkan not), geçmiş ----------
  // roster/{uid} = { name, seen }: ekipte kimler var (çevrimiçi olmasalar da)
  joinRoster() {
    if (!this.auth || !this.auth.uid) return;
    this.rest('PUT', `roster/${this.auth.uid}`, { name: this.auth.name || 'Biri', seen: { '.sv': 'timestamp' } }).catch(() => {});
  }
  // Aynı kişi birden çok cihazdan bağlanabilir (bilgisayar + telefon). Her cihazın kimliği (uid) ayrıdır;
  // ad aynıysa ekip listesinde, çevrimiçi listesinde ve @bahsetmelerde tek kişi sayılır (uids: o kişinin cihazları).
  roster() {
    const r = this.mirror.roster || {}, me = this.auth && this.auth.uid, people = new Map();
    const add = (uid, name, seen) => {
      const nm = String(name || 'Biri').slice(0, 40), key = normName(nm) || uid;
      let p = people.get(key);
      if (!p) { p = { uid, uids: [], name: nm, me: false, seen: -1 }; people.set(key, p); }
      if (!p.uids.includes(uid)) p.uids.push(uid);
      if (uid === me) { p.me = true; p.uid = uid; p.name = nm; }
      else if (!p.me && (Number(seen) || 0) > p.seen) { p.uid = uid; p.name = nm; p.seen = Number(seen) || 0; }
    };
    for (const [uid, m] of Object.entries(r)) if (m && typeof m === 'object') add(uid, uid === me ? (this.auth.name || m.name) : m.name, m.seen);
    if (me && ![...people.values()].some(x => x.me)) add(me, this.auth.name || 'Ben', 0);
    return [...people.values()].map(({ uid, uids, name, me: isMe }) => ({ uid, uids, name, me: isMe }))
      .sort((a, b) => (b.me - a.me) || a.name.localeCompare(b.name, 'tr'));
  }
  // bir kişiye (bütün cihazlarına) gelen kutusu mesajı; kendimize göndermeyiz
  sendToPerson(uid, msg) {
    const p = this.roster().find(m => m.uids.includes(uid));
    if (p && p.me) return false;
    let ok = false;
    for (const u of (p ? p.uids : [uid])) ok = this.sendInbox(u, msg) || ok;
    return ok;
  }
  // inbox/{uid}/{id} = { type: 'mention' | 'sticky', note, preview, from, fromUid, at }
  sendInbox(uid, msg) {
    if (!this.auth || !uid || uid === this.auth.uid) return false;
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const path = `inbox/${uid}/${id}`;
    const v = { ...msg, from: this.auth.name || 'Biri', fromUid: this.auth.uid, at: Date.now() };
    this.pending[path] = v;   // çevrimdışıysa bağlanınca gider
    this.saveCacheSoon();
    this.flushSoon(100);
    return true;
  }
  checkInbox() {
    if (!this.auth) return;
    const box = ((this.mirror.inbox || {})[this.auth.uid]) || {};
    for (const [id, m] of Object.entries(box)) {
      if (!m || typeof m !== 'object' || this.inboxSeen.has(id)) continue;
      this.inboxSeen.add(id);
      if (!(Number(m.at) < Date.now() - 7 * 864e5)) this.emit('inbox', { id, ...m });   // bir haftadan eskiyse sessizce at
      this.pending[`inbox/${this.auth.uid}/${id}`] = null;
      this.flushSoon(300);
    }
  }
  queueMentions(noteId, before) {
    const q = this.mentionQ.get(noteId) || { before };
    clearTimeout(q.timer);
    q.timer = setTimeout(() => this.flushMentions(noteId), 4000);   // yazma bitsin ("@Al" yazarken Ali'ye gitmesin)
    this.mentionQ.set(noteId, q);
  }
  flushMentions(noteId) {
    const q = this.mentionQ.get(noteId);
    this.mentionQ.delete(noteId);
    if (q) clearTimeout(q.timer);
    const n = ((this.mirror.board || {}).notes || {})[noteId];
    if (!q || !n || !this.auth) return;
    const roster = this.roster(), old = mentionsIn(q.before, roster);
    const mine = new Set((roster.find(m => m.me) || { uids: [this.auth.uid] }).uids);
    for (const uid of mentionsIn(n.text, roster)) {
      if (!mine.has(uid) && !old.includes(uid)) this.sendInbox(uid, { type: 'mention', note: noteId, preview: firstLineOf(n.text) });
    }
  }
  // ekip notu geçmişi: teams/{kod}_hist/{not}/{kayıt} = { text, by, at } (canlı akışta değil, açınca okunur)
  histUrl(sub, tok) {
    const root = this.keyMode() ? `teams/${this.cfg.team}_hist` : 'team_hist';
    return `${this.cfg.databaseURL}/${root}/${sub}.json${tok ? '?auth=' + encodeURIComponent(tok) : ''}`;
  }
  async histRest(method, sub, body) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const tok = await this.token();
      const res = await this.fetch(this.histUrl(sub, tok), { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
      if (res.status === 401 && attempt === 0) { this.auth.expiresAt = 0; continue; }
      const text = await res.text();
      let json = null; try { json = text ? JSON.parse(text) : null; } catch {}
      return { ok: res.ok, json };
    }
    return { ok: false };
  }
  // önceki hâli sakla: 10 dakikada bir (aynı kişi yazıyorsa) ya da başkasının yazdığının üstüne yazılırken
  snapshot(noteId, prev, now) {
    if (!this.auth || typeof prev.text !== 'string' || !prev.text.trim()) return;
    const last = this.histAt.get(noteId) || 0;
    const other = prev.byUid && prev.byUid !== this.auth.uid;
    if (!other && now - last < 10 * 60e3) return;
    this.histAt.set(noteId, now);
    const key = now.toString(36) + Math.random().toString(36).slice(2, 6);
    this.histRest('PUT', `${noteId}/${key}`, { text: prev.text, by: String(prev.by || ''), at: Number(prev.t) || now }).catch(() => {});
  }
  markHistory(noteId) { this.histAt.delete(noteId); }   // geri dönmeden önce: şimdiki hâl de kaydedilsin
  async history(noteId) {
    if (!this.auth || !/^[\w-]{1,64}$/.test(String(noteId))) return { error: 'Geçmiş okunamadı' };
    const r = await this.histRest('GET', noteId);
    if (!r.ok) return { error: 'Geçmiş okunamadı (bağlantı yok olabilir)' };
    const list = Object.entries(r.json || {}).filter(([, v]) => v && typeof v.text === 'string')
      .map(([id, v]) => ({ id, text: v.text, by: String(v.by || ''), at: Number(v.at) || 0 })).sort((a, b) => b.at - a.at);
    // en fazla 30 kayıt tutulur
    for (const old of list.slice(30)) this.histRest('DELETE', `${noteId}/${old.id}`).catch(() => {});
    return { list: list.slice(0, 30) };
  }

  imageUrl(name, tok) {
    const q = tok ? '?auth=' + encodeURIComponent(tok) : '';
    return `${this.cfg.databaseURL}/teams/${this.cfg.team}_img/${String(name).replace(/\./g, ',')}.json${q}`;
  }
  async imageRest(method, name, body) {
    if (!this.canImages() || !IMG_NAME.test(name)) return { ok: false };
    for (let attempt = 0; attempt < 2; attempt++) {
      const tok = await this.token();
      const res = await this.fetch(this.imageUrl(name, tok), {
        method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body)
      });
      if (res.status === 401 && attempt === 0) { this.auth.expiresAt = 0; continue; }
      const text = await res.text();
      let json = null; try { json = text ? JSON.parse(text) : null; } catch {}
      return { ok: res.ok, status: res.status, json };
    }
    return { ok: false };
  }
  async putImage(name, buf, type) {
    try {
      const r = await this.imageRest('PUT', name, { d: b64FromBytes(toBytes(buf)), type: String(type || ''), by: this.auth.name || '', at: { '.sv': 'timestamp' } });
      return !!r.ok;
    } catch { return false; }
  }
  async getImage(name) {
    try {
      const r = await this.imageRest('GET', name);
      if (!r.ok || !r.json || typeof r.json.d !== 'string') return null;
      return bytesFromB64(r.json.d);
    } catch { return null; }
  }

  async rest(method, path, body, headers = {}) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const tok = await this.token();
      const res = await this.fetch(this.url(path, tok), {
        method, headers: { 'Content-Type': 'application/json', ...headers },
        body: body === undefined ? undefined : JSON.stringify(body)
      });
      if (res.status === 401 && attempt === 0) { this.auth.expiresAt = 0; continue; }   // jeton süresi dolmuş: yenile, tekrar dene
      const text = await res.text();
      let json = null; try { json = text ? JSON.parse(text) : null; } catch {}
      return { ok: res.ok, status: res.status, json, etag: res.headers.get('etag') };
    }
  }

  // ---------- canlı akış ----------
  stop() {
    for (const id of [...this.mentionQ.keys()]) this.flushMentions(id);   // kapanırken bekleyen bahsetmeler gitsin
    this.stopPresence();
    this.gen++;
    if (this.stream) { try { this.stream.abort(); } catch {} this.stream = null; }
    clearTimeout(this.flushT);
  }
  async start() {
    this.stop();
    if (!this.cfg || !this.auth) return;
    const gen = this.gen;
    this.lastDataSig = this.lastLocksSig = null;
    this.emit('data', this.uiState());      // önbellekteki veriyi hemen göster
    this.setStatus('connecting');
    this.loop(gen);
  }
  async loop(gen) {
    while (gen === this.gen) {
      let result;
      try { result = await this.listen(gen); }
      catch (e) { result = { error: e }; }
      if (gen !== this.gen) return;
      if (result && result.denied) {
        // okuma izni yok: ekipte sahip yoksa sahipliği almayı dene, yoksa "ekipte değilsin"
        if (this.keyMode()) {
          this.setStatus('denied', 'Ekibe ulaşılamadı. Firebase’de Realtime Database → Rules sekmesine NomadApp’ın güncel kurallarını (firebase/database.rules.json) yapıştırıp Publish dediğinden emin ol.');
          await sleep(this.deniedRetryMs); this.deniedOnce = false; continue;
        }
        const claimed = await this.claimOwnership().catch(() => false);
        if (gen !== this.gen) return;
        if (!claimed) {
          const email = this.auth ? this.auth.email : '';
          this.setStatus('denied', this.verified()
            ? 'Bu hesap ekipte değil. Ekip sahibinden e-postanı (' + email + ') eklemesini iste.'
            : email + ' adresine gelen doğrulama bağlantısına tıkla. Ekip sahibi seni eklediyse notlar o zaman açılır.');
          await sleep(this.deniedRetryMs); this.deniedOnce = false; continue;
        }
        this.deniedOnce = false;
        continue;
      }
      if (result && result.reconnect) continue;
      if (result && result.authError) { this.setStatus('signedOut', result.authError); this.auth = null; this.store && this.store.clearAuth && this.store.clearAuth(); return; }
      this.setStatus('offline', 'Bağlantı yok, yeniden deneniyor…');
      await sleep(RETRY_MS[Math.min(this.retry++, RETRY_MS.length - 1)]);
    }
  }
  async listen(gen) {
    let tok;
    try { tok = await this.token(); }
    catch (e) { return e.userError && !e.network ? { authError: 'Oturum sona erdi, tekrar giriş yap. (' + e.message + ')' } : { error: e }; }
    const ctrl = new AbortController();
    this.stream = ctrl;
    const res = await this.fetch(this.url('', tok), { headers: { Accept: 'text/event-stream' }, signal: ctrl.signal, redirect: 'follow' });
    if (res.status === 401 || res.status === 403) {
      // önce jetonu yenileyip bir kez daha dene; yine reddedilirse gerçekten izin yok
      if (!this.deniedOnce) { this.deniedOnce = true; this.auth.expiresAt = 0; return { reconnect: true }; }
      return { denied: true };
    }
    if (!res.ok || !res.body) return { error: new Error('HTTP ' + res.status) };
    const reader = res.body.getReader ? res.body.getReader() : null;
    const dec = new TextDecoder();
    let buf = '', first = true;
    const handle = async (event, dataStr) => {
      let data = null; try { data = JSON.parse(dataStr); } catch {}
      if (event === 'put' || event === 'patch') {
        this.applyEvent(event, data);
        if (first) { first = false; this.retry = 0; this.deniedOnce = false; this.setStatus('online'); this.flushSoon(0); this.startPresence(); }
        this.emitData();
      } else if (event === 'cancel') {
        return { denied: true };
      } else if (event === 'auth_revoked') {
        if (this.auth) this.auth.expiresAt = 0;
        return { reconnect: true };
      }
      return null;
    };
    const consume = async chunk => {
      buf += chunk.replace(/\r\n/g, '\n');
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const block = buf.slice(0, i); buf = buf.slice(i + 2);
        let event = 'message', data = '';
        for (const line of block.split('\n')) {
          if (line.startsWith('event:')) event = line.slice(6).trim();
          else if (line.startsWith('data:')) data += line.slice(5).trim();
        }
        const r = await handle(event, data);
        if (r) return r;
      }
      return null;
    };
    try {
      if (reader) {
        for (;;) {
          const { value, done } = await reader.read();
          if (done || gen !== this.gen) break;
          const r = await consume(dec.decode(value, { stream: true }));
          if (r) { ctrl.abort(); return r; }
        }
      } else {
        for await (const chunk of res.body) {
          if (gen !== this.gen) break;
          const r = await consume(typeof chunk === 'string' ? chunk : dec.decode(chunk, { stream: true }));
          if (r) { ctrl.abort(); return r; }
        }
      }
    } catch (e) { if (gen === this.gen) return { error: e }; }
    return { closed: true };
  }

  // ---------- yerel ağaç ----------
  static setAt(root, path, value) {
    const parts = String(path || '/').split('/').filter(Boolean);
    if (!parts.length) return value === null ? {} : (typeof value === 'object' ? value : {});
    let o = root;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!o[parts[i]] || typeof o[parts[i]] !== 'object') o[parts[i]] = {};
      o = o[parts[i]];
    }
    const k = parts[parts.length - 1];
    if (value === null) delete o[k]; else o[k] = value;
    return root;
  }
  applyEvent(type, ev) {
    if (!ev) return;
    const path = ev.path || '/';
    if (type === 'put') this.mirror = CompanySync.setAt(this.mirror, path, clone(ev.data));
    else if (type === 'patch' && ev.data && typeof ev.data === 'object') {
      for (const [k, v] of Object.entries(ev.data)) this.mirror = CompanySync.setAt(this.mirror, (path === '/' ? '' : path) + '/' + k, clone(v));
    }
    // henüz gönderilmemiş yerel değişiklikleri sunucudan gelen verinin üstüne tekrar uygula
    for (const [p, v] of Object.entries(this.pending)) this.mirror = CompanySync.setAt(this.mirror, p, clone(v));
    this.checkInbox();
    this.emitIcons();
    // kilitlerin görülme zamanı (yerel saatle; bilgisayar saatleri farklı olabilir).
    // Yalnızca şu an var olan kilitler tutulur: her yenilemede yeni kayıt birikmesin.
    const locks = (this.mirror.locks) || {};
    const now = Date.now(), seen = {};
    for (const id of Object.keys(locks)) {
      const l = locks[id];
      const key = id + ':' + (l && l.at);
      seen[key] = this.lockSeen[key] || now;
    }
    this.lockSeen = seen;
    const pres = (this.mirror.presence) || {};
    for (const uid of Object.keys(pres)) {
      const key = uid + ':' + (pres[uid] && pres[uid].at);
      if (!this.presenceSeen[key]) this.presenceSeen[key] = now;
    }
    // Sunucu saatiyle yerel saat farkı: kendi kalp atışımız geri geldiğinde ölçülür.
    // Böylece kapanmış (ya da çökmüş) birinin eski kaydı, bağlanır bağlanmaz "çevrimiçi" görünmez.
    const mine = this.auth && pres[this.auth.uid];
    if (mine && typeof mine.at === 'number' && this.beatSentAt) {
      const k = this.auth.uid + ':' + mine.at;
      if (this.presenceSeen[k] >= this.beatSentAt && this.skewKey !== k) { this.skewKey = k; this.presenceSkew = this.presenceSeen[k] - mine.at; }
    }
    // önbelleğe yalnızca pano değişince yaz (çevrimiçi kaydı ve kilit yenilemeleri her yarım dakikada bir gelir)
    if (!CompanySync.onlyLive(path, type === 'patch' ? ev.data : null)) this.saveCacheSoon();
  }
  // olay yalnızca "kim çevrimiçi" ya da kilit kaydına mı dokunuyor?
  static onlyLive(path, patchData) {
    const live = p => /^\/?(presence|locks)(\/|$)/.test(p);
    if (path === '/' || path === '') {
      if (!patchData || typeof patchData !== 'object') return false;
      const keys = Object.keys(patchData);
      return keys.length > 0 && keys.every(k => live(k));
    }
    return live(path);
  }

  // ---------- kim çevrimiçi ----------
  onlineList() {
    if (!this.keyMode() || !this.auth) return [];
    const pres = this.mirror.presence || {}, now = Date.now(), out = [];
    const skew = this.presenceSkew;   // bilinmiyorsa (ilk kalp atışı dönmeden) yalnızca kendimizi gösteririz
    const people = new Map();
    const put = (uid, name, me) => {
      const nm = String(name || 'Biri').slice(0, 40), key = normName(nm) || uid;
      let x = people.get(key);
      if (!x) { x = { uid, uids: [], name: nm, me: false }; people.set(key, x); out.push(x); }
      if (!x.uids.includes(uid)) x.uids.push(uid);
      if (me) { x.me = true; x.uid = uid; x.name = nm; }
    };
    for (const [uid, p] of Object.entries(pres)) {
      if (!p || typeof p !== 'object') continue;
      const me = uid === this.auth.uid;
      const fresh = me || (typeof p.at === 'number' && skew !== undefined && now - skew - p.at < this.presenceTtl);
      if (fresh) put(uid, me ? this.auth.name : p.name, me);
    }
    if (this.status === 'online' && !out.some(x => x.me)) put(this.auth.uid, this.auth.name, true);
    return out.sort((a, b) => (b.me - a.me) || a.name.localeCompare(b.name, 'tr'));
  }
  emitPresence(force) {
    const list = this.onlineList();
    const sig = JSON.stringify(list);
    // eski görülme kayıtlarını temizle
    const cut = Date.now() - 10 * 60e3;
    for (const [k, t] of Object.entries(this.presenceSeen)) if (t < cut) delete this.presenceSeen[k];
    if (!force && sig === this.lastPresenceSig) return;
    this.lastPresenceSig = sig;
    this.emit('presence', list);
  }
  beat() {
    if (!this.keyMode() || !this.auth || this.status !== 'online') return;
    if (!this.beatSentAt) this.beatSentAt = Date.now();
    this.rest('PUT', `presence/${this.auth.uid}`, { name: this.auth.name, at: { '.sv': 'timestamp' } }).catch(() => {});
  }
  startPresence() {
    this.stopPresence();
    this.joinRoster();
    if (!this.keyMode()) return;
    this.beat();
    this.presenceT = setInterval(() => this.beat(), this.presenceEvery);
    this.presenceTick = setInterval(() => this.emitPresence(), Math.min(15e3, this.presenceTtl / 3));
    this.emitPresence(true);
  }
  stopPresence(remove) {
    clearInterval(this.presenceT); clearInterval(this.presenceTick); this.presenceT = this.presenceTick = null;
    this.beatSentAt = 0;
    if (remove && this.keyMode() && this.auth) this.rest('DELETE', `presence/${this.auth.uid}`).catch(() => {});
  }

  // ---------- arayüz için veri ----------
  uiState() {
    const board = this.mirror.board || {};
    const tabsRaw = board.tabs || {}, notesRaw = board.notes || {};
    const tabs = Object.entries(tabsRaw)
      .map(([id, t]) => ({ id, name: t.name || 'Sekme', color: t.color || '#9ec9f2', order: Number(t.order) || 0 }))
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'tr'));
    const byTab = {};
    for (const [id, n] of Object.entries(notesRaw)) {
      if (!n || !tabsRaw[n.tab]) continue;
      (byTab[n.tab] = byTab[n.tab] || []).push({
        id, text: String(n.text || ''), pinned: !!n.pinned, t: Number(n.t) || 0, ...(n.done === true ? { done: true } : {}),
        ...(colOf(n.col) ? { col: colOf(n.col) } : {}), ...(ordOf(n.ord) !== null ? { ord: ordOf(n.ord) } : {}),
        by: n.by || '', byUid: n.byUid || '', ...(n.size !== undefined ? { size: n.size } : {}), ...styleOf(n),
        ...(imagesOf(n.images).length ? { images: imagesOf(n.images) } : {}), ...extraOf(n)
      });
    }
    const trash = Object.entries(board.trash || {}).filter(([, e]) => e && typeof e === 'object')
      .map(([id, e]) => trashEntry({ ...e, id })).sort((a, b) => b.at - a.at);
    // yazılmayı bekleyen yerel değişiklikleri de göster (çevrimdışıyken kaybolmuş gibi görünmesin)
    const templates = Object.entries(board.templates || {}).filter(([, e]) => e && typeof e === 'object')
      .map(([id, e]) => tplEntry({ ...e, id })).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
    return { tabs: tabs.map(t => ({ id: t.id, name: t.name, color: t.color, notes: byTab[t.id] || [] })), trash, templates, roster: this.roster(), ver: this.ver };
  }
  // force: arayüz istedi (pencere yeniden yüklendi vb.), değişmemiş olsa da gönder
  emitData(force) {
    const ui = this.uiState();
    const sig = JSON.stringify([ui.tabs, ui.trash, ui.templates, ui.roster]);
    if (!force && sig === this.lastDataSig) {   // pano aynı: yalnızca kilit / çevrimiçi değişmiş olabilir
      this.emitLocks();
      this.emitPresence();
      return;
    }
    this.lastDataSig = sig;
    this.ver++;
    ui.ver = this.ver;
    // taban: arayüzün bu sürümde bildiği hal (değişiklik tespiti buna göre yapılır)
    this.base = { tabs: {}, notes: {}, trash: {}, templates: {} };
    for (const e of ui.trash || []) this.base.trash[e.id] = JSON.stringify(e);
    for (const e of ui.templates || []) this.base.templates[e.id] = JSON.stringify(e);
    ui.tabs.forEach((t, i) => {
      this.base.tabs[t.id] = { name: t.name, color: t.color, order: i };
      this.seen.tabs.add(t.id);
      t.notes.forEach(n => { this.base.notes[n.id] = { tab: t.id, text: n.text, pinned: n.pinned, done: !!n.done, col: colOf(n.col), ord: ordOf(n.ord), size: n.size, images: imagesStr(n.images), ...styleKeys(n), ...extraKeys(n) }; this.seen.notes.add(n.id); });
    });
    this.bases.set(this.ver, this.base);
    for (const v of this.bases.keys()) if (v < this.ver - 30) this.bases.delete(v);
    this.emit('data', ui);
    this.emitLocks(force);
    this.emitPresence();
  }
  emitLocks(force) {
    const locks = this.activeLocks();
    const sig = JSON.stringify(locks);
    if (!force && sig === this.lastLocksSig) return;
    this.lastLocksSig = sig;
    this.emit('locks', locks);
  }

  // ---------- arayüzden gelen kayıt: sadece değişenleri yaz ----------
  saveUi(ui) {
    if (!this.auth || !ui || !Array.isArray(ui.tabs)) return;
    const upd = {};
    const now = Date.now();
    const curTabs = new Set(), curNotes = new Set();
    // arayüzün gerçekten gördüğü sürümle karşılaştır: o arada gelen uzak değişiklikler "kullanıcı değiştirdi" sanılmasın
    const base = (ui.ver !== undefined && this.bases.get(ui.ver)) || this.base;
    const remember = (kind, id, val) => { for (const b of [this.base, ...this.bases.values()]) { if (val === undefined) delete b[kind][id]; else b[kind][id] = val; } };
    ui.tabs.forEach((t, i) => {
      curTabs.add(t.id);
      const want = { name: String(t.name || 'Sekme').slice(0, 24), color: t.color || '#9ec9f2', order: i };
      const b = base.tabs[t.id];
      if (!b || b.name !== want.name || b.color !== want.color || b.order !== want.order) {
        upd[`board/tabs/${t.id}/name`] = want.name; upd[`board/tabs/${t.id}/color`] = want.color; upd[`board/tabs/${t.id}/order`] = want.order;
        remember('tabs', t.id, want); this.seen.tabs.add(t.id);
      }
      (t.notes || []).forEach(n => {
        curNotes.add(n.id);
        const want2 = { tab: t.id, text: String(n.text || ''), pinned: !!n.pinned, done: !!n.done, col: colOf(n.col), ord: ordOf(n.ord), size: n.size, images: imagesStr(n.images), ...styleKeys(n), ...extraKeys(n) };
        const b2 = base.notes[n.id];
        const extraChanged = !b2 || Object.keys(EXTRA).some(k => (b2[k] === undefined ? null : b2[k]) !== want2[k]);
        const styleChanged = !b2 || STYLE.some(k => (b2[k] || null) !== want2[k]);
        const imagesChanged = !b2 || (b2.images || null) !== want2.images;
        const boardChanged = !b2 || (b2.col || null) !== want2.col || (b2.ord === undefined ? null : b2.ord) !== want2.ord;
        const changed = !b2 || b2.tab !== want2.tab || b2.text !== want2.text || b2.pinned !== want2.pinned || !!b2.done !== want2.done || b2.size !== want2.size || styleChanged || imagesChanged || boardChanged || extraChanged;
        if (!changed) return;
        const textChanged = !b2 || b2.text !== want2.text;
        // yalnızca yeri / işareti değişen not bu arada başkası tarafından silinmişse: silme kazansın (yarım not kalmasın)
        if (!textChanged && !(((this.mirror.board || {}).notes || {})[n.id])) return;
        const p = `board/notes/${n.id}`;
        // yazı yalnızca değiştiyse gönderilir: kart taşımak, başkasının o an yazdığını eski hâliyle ezmesin
        upd[p + '/tab'] = want2.tab; upd[p + '/pinned'] = want2.pinned; upd[p + '/done'] = want2.done || null;
        if (textChanged) upd[p + '/text'] = want2.text;
        if (boardChanged) { upd[p + '/col'] = want2.col; upd[p + '/ord'] = want2.ord; }
        if (want2.size !== undefined) upd[p + '/size'] = want2.size;
        if (styleChanged) STYLE.forEach(k => { upd[p + '/' + k] = want2[k]; });   // null = sil
        if (imagesChanged) upd[p + '/images'] = want2.images;
        if (extraChanged) for (const k of Object.keys(EXTRA)) upd[p + '/' + k] = want2[k];
        if (textChanged) {
          upd[p + '/t'] = now; upd[p + '/by'] = this.auth.name; upd[p + '/byUid'] = this.auth.uid;
          const prev = ((this.mirror.board || {}).notes || {})[n.id];
          if (b2 && prev) this.snapshot(n.id, prev, now);
          this.queueMentions(n.id, b2 ? b2.text : '');
        }
        else if (!b2) { upd[p + '/t'] = n.t || now; upd[p + '/by'] = this.auth.name; upd[p + '/byUid'] = this.auth.uid; }
        remember('notes', n.id, want2); this.seen.notes.add(n.id);
      });
    });
    // silinenler: sadece arayüzün bu sürümde gördüğü ve artık listede olmayanlar
    for (const id of Object.keys(base.notes)) {
      if (!curNotes.has(id) && this.seen.notes.has(id)) { upd[`board/notes/${id}`] = null; remember('notes', id, undefined); }
    }
    // çöp kutusu: yeni girenler yazılır, çıkanlar (geri getirilen, kalıcı silinen, süresi dolan) silinir
    if (Array.isArray(ui.trash)) {
      const bt = base.trash || {}, cur = new Set();
      for (const raw of ui.trash) {
        if (!raw || !raw.id) continue;
        const e = trashEntry(raw);
        if (e.at < now - TRASH_DAYS * 864e5) continue;
        cur.add(e.id);
        const sig = JSON.stringify(e);
        if (bt[e.id] !== sig) {
          const { id, ...rest } = e;
          upd[`board/trash/${id}`] = { ...rest, images: imagesStr(rest.images) };
          for (const b of [this.base, ...this.bases.values()]) (b.trash = b.trash || {})[id] = sig;
        }
      }
      for (const id of Object.keys(bt)) if (!cur.has(id)) { upd[`board/trash/${id}`] = null; for (const b of [this.base, ...this.bases.values()]) if (b.trash) delete b.trash[id]; }
    }
    if (Array.isArray(ui.templates)) {
      const bt = base.templates || {}, cur = new Set();
      for (const raw of ui.templates) {
        if (!raw || !raw.id) continue;
        const e = tplEntry(raw); cur.add(e.id);
        const sig = JSON.stringify(e);
        if (bt[e.id] !== sig) {
          const { id, ...rest } = e;
          upd[`board/templates/${id}`] = rest;
          for (const b of [this.base, ...this.bases.values()]) (b.templates = b.templates || {})[id] = sig;
        }
      }
      for (const id of Object.keys(bt)) if (!cur.has(id)) { upd[`board/templates/${id}`] = null; for (const b of [this.base, ...this.bases.values()]) if (b.templates) delete b.templates[id]; }
    }
    for (const id of Object.keys(base.tabs)) {
      if (!curTabs.has(id) && this.seen.tabs.has(id)) {
        upd[`board/tabs/${id}`] = null; remember('tabs', id, undefined);
        // sekmeyle birlikte içindeki (bildiğimiz) notları da sil
        const notes = (this.mirror.board && this.mirror.board.notes) || {};
        for (const [nid, n] of Object.entries(notes)) if (n && n.tab === id) upd[`board/notes/${nid}`] = null;
      }
    }
    if (!Object.keys(upd).length) return;
    // önce yerel ağaca uygula (anında görünsün), sonra gönder
    for (const [p, v] of Object.entries(upd)) { this.mirror = CompanySync.setAt(this.mirror, p, clone(v)); this.pending[p] = v; }
    // bir yolu üst yolunu silen yazmayla çakıştırma (Firebase "ancestor" hatası verir)
    this.compactPending();
    this.saveCacheSoon();
    this.flushSoon(150);
  }
  compactPending() {
    const keys = Object.keys(this.pending).sort();
    for (const k of keys) {
      for (const other of keys) {
        if (other !== k && k.startsWith(other + '/') && this.pending[other] === null) delete this.pending[k];
      }
    }
  }
  flushSoon(ms) { clearTimeout(this.flushT); this.flushT = setTimeout(() => this.flush(), ms); }
  async flush() {
    if (!this.auth || this.status === 'denied') return;
    const batch = { ...this.pending };
    if (!Object.keys(batch).length) return;
    try {
      const r = await this.rest('PATCH', '', batch);
      if (r && r.ok) {
        for (const k of Object.keys(batch)) if (JSON.stringify(this.pending[k]) === JSON.stringify(batch[k])) delete this.pending[k];
        this.saveCacheSoon();
        this.emit('status', this.publicStatus());
        if (Object.keys(this.pending).length) this.flushSoon(100);
      } else if (r && (r.status === 401 || r.status === 403)) {
        this.emit('error', 'Bu değişiklik için izin yok (ekipte olduğundan emin ol).');
      } else this.flushSoon(5e3);
    } catch { this.flushSoon(5e3); }
  }

  // ---------- kart kilidi ----------
  // kilit sahibinin görünen adı: aynı adla öbür cihazımızsa "Diğer cihazın"
  lockName(name) {
    return this.auth && normName(name) && normName(name) === normName(this.auth.name) ? 'Diğer cihazın' : (name || 'Biri');
  }
  activeLocks() {
    const locks = this.mirror.locks || {};
    const now = Date.now(), out = {};
    for (const [id, l] of Object.entries(locks)) {
      if (!l || !this.auth || l.uid === this.auth.uid) continue;
      const seen = this.lockSeen[id + ':' + l.at] || now;
      if (now - seen < LOCK_TTL) out[id] = { name: this.lockName(l.name), uid: l.uid };
    }
    return out;
  }
  async lock(noteId) {
    if (!this.auth) return { ok: false, reason: 'Giriş yapılmamış.' };
    const other = this.activeLocks()[noteId];
    if (other) return { ok: false, by: other.name };
    const mine = { uid: this.auth.uid, name: this.auth.name, at: { '.sv': 'timestamp' } };
    if (this.status === 'online') {
      try {
        // koşullu yazma: kilit o arada başkası tarafından alındıysa reddedilir
        let g;
        try { g = await this.rest('GET', `locks/${noteId}`, undefined, { 'X-Firebase-ETag': 'true' }); }
        catch { g = await this.rest('GET', `locks/${noteId}`); }   // telefonda (tarayıcı) bu başlık engellenirse koşulsuz devam
        const cur = g && g.json;
        if (cur && cur.uid !== this.auth.uid) {
          const seenKey = noteId + ':' + cur.at;
          if (!this.lockSeen[seenKey]) this.lockSeen[seenKey] = Date.now();
          if (Date.now() - this.lockSeen[seenKey] < LOCK_TTL) return { ok: false, by: this.lockName(cur.name) };
        }
        const p = await this.rest('PUT', `locks/${noteId}`, mine, g && g.etag ? { 'if-match': g.etag } : {});
        if (p && p.status === 412) {
          const again = await this.rest('GET', `locks/${noteId}`);
          return { ok: false, by: this.lockName(again && again.json && again.json.name) };
        }
      } catch {}
    }
    clearInterval(this.myLocks.get(noteId));
    this.myLocks.set(noteId, setInterval(() => { this.rest('PUT', `locks/${noteId}`, mine).catch(() => {}); }, LOCK_REFRESH));
    return { ok: true };
  }
  unlock(noteId) {
    const t = this.myLocks.get(noteId);
    if (t === undefined) return;
    clearInterval(t); this.myLocks.delete(noteId);
    const l = this.mirror.locks && this.mirror.locks[noteId];
    if (!l || (this.auth && l.uid === this.auth.uid)) this.rest('DELETE', `locks/${noteId}`).catch(() => {});
  }

  // ---------- ekip ----------
  async claimOwnership() {
    const r = await this.rest('PUT', 'meta/owner', { uid: this.auth.uid, email: this.auth.email, name: this.auth.name });
    return !!(r && r.ok);
  }
  members() {
    const m = this.mirror.members || {};
    return Object.entries(m).map(([key, v]) => ({ key, email: (v && v.email) || key.replace(/,/g, '.'), name: (v && v.name) || '' }))
      .sort((a, b) => a.email.localeCompare(b.email));
  }
  async addMember(email) {
    const e = String(email || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw userErr('Geçerli bir e-posta yaz.');
    const r = await this.rest('PUT', `members/${emailKey(e)}`, { email: e, addedAt: { '.sv': 'timestamp' } });
    if (!r || !r.ok) throw userErr(r && r.status === 401 ? 'Üye eklemek için ekip sahibi olmalısın.' : 'Üye eklenemedi.');
    // sunucudan yayın gelmeden listede görünsün
    this.mirror.members = { ...(this.mirror.members || {}), [emailKey(e)]: { email: e } };
    return this.members();
  }
  async removeMember(key) {
    const r = await this.rest('DELETE', `members/${key}`);
    if (!r || !r.ok) throw userErr('Üye çıkarılamadı.');
    if (this.mirror.members) { const m = { ...this.mirror.members }; delete m[key]; this.mirror.members = m; }
    return this.members();
  }

  // ---------- önbellek ----------
  saveCache() { try { this.store && this.store.saveCache && this.store.saveCache({ mirror: this.mirror, pending: this.pending }); } catch {} }
  saveCacheSoon() { clearTimeout(this.cacheT); this.cacheT = setTimeout(() => this.saveCache(), 500); }
}

const API = { CompanySync, parseConnection, connectionCode, emailKey, newTeamKey };
if (HAS_NODE) module.exports = API; else globalThis.KenarCompany = API;
