// Google hesabı bağlantısı (bilgisayar): izin tarayıcıda verilir, Google yerel adrese döner (loopback + PKCE).
// İstenen izinler yalnızca: e-posta (kim bağlı), NomadApp'in Drive'da oluşturduğu dosyalar (drive.file) ve
// uygulamaya ayrılmış gizli alan (drive.appdata). Drive'ın geri kalanı görülmez.
'use strict';
const http = require('http');
const crypto = require('crypto');
const { EventEmitter } = require('events');

const SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/drive.file', 'https://www.googleapis.com/auth/drive.appdata'];
const b64url = buf => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const userErr = (msg, extra = {}) => Object.assign(new Error(msg), { userError: true }, extra);
function emailOf(idToken) {
  try {
    const p = String(idToken || '').split('.')[1];
    return JSON.parse(Buffer.from(p.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')).email || '';
  } catch { return ''; }
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const page = (title, text) => `<!doctype html><html lang="tr"><meta charset="utf-8"><title>NomadApp</title>
<body style="margin:0;height:100vh;display:grid;place-items:center;background:#1E222B;color:#E8E6E1;font:16px 'Segoe UI',system-ui,sans-serif">
<div style="text-align:center;max-width:420px;padding:24px"><div style="width:56px;height:56px;margin:0 auto 14px;border-radius:16px;background:#E2B062;color:#2A1E0B;display:grid;place-items:center;font-size:26px;font-weight:800">N</div>
<h2 style="margin:0 0 8px">${esc(title)}</h2><p style="margin:0;opacity:.75;line-height:1.5">${esc(text)}</p></div></body></html>`;

const DRIVE_SCOPES = SCOPES.filter(s => /\/drive\./.test(s));
const hasDrive = scope => !scope || DRIVE_SCOPES.every(s => String(scope).split(/\s+/).includes(s));   // kullanıcı izin sayfasında kutuyu boş bırakabilir

class GoogleAuth extends EventEmitter {
  // config: { clientId, clientSecret } (sürüm derlenirken GitHub Secrets'tan gelir)
  // store: { load(), save(auth), clear() } · openUrl(url): sistem tarayıcısında aç
  constructor({ config, store, openUrl, endpoints = {}, fetchImpl } = {}) {
    super();
    this.config = config && config.clientId ? config : null;
    this.store = store || null;
    this.openUrl = openUrl || (() => {});
    this.ep = {
      auth: 'https://accounts.google.com/o/oauth2/v2/auth',
      token: 'https://oauth2.googleapis.com/token',
      revoke: 'https://oauth2.googleapis.com/revoke',
      ...endpoints
    };
    this.timeoutMs = 25000;   // yanıt gelmezse bekleyip kalma
    this.fetch = fetchImpl || ((...a) => fetch(...a));
    this.auth = null;   // { refreshToken, accessToken, expiresAt, email }
    this.reload();
    this.pending = null;
    this.refreshing = null;
  }
  // Kayıtlı izni okur. Windows şifre çözme uygulama hazır olmadan çalışmaz; o zaman uygulama hazır olunca yeniden çağrılır.
  reload() {
    if (this.auth) return;
    let a = null; try { a = this.store && this.store.load ? this.store.load() : null; } catch {}
    if (a && a.refreshToken) { this.auth = a; this.emit('status', this.status()); }
  }
  available() { return !!this.config; }
  connected() { return !!(this.auth && this.auth.refreshToken); }
  status() {
    return { available: this.available(), connected: this.connected(), email: (this.auth && this.auth.email) || '', connecting: !!this.pending };
  }
  save() { try { this.store && this.store.save && this.store.save(this.auth); } catch {} }

  // Tarayıcıda Google izin sayfasını açar; kullanıcı izin verince Google bu bilgisayardaki geçici adrese döner.
  async connect({ timeoutMs = 5 * 60e3 } = {}) {
    if (!this.available()) throw userErr('Google bağlantısı bu sürümde ayarlı değil.');
    if (this.pending) { this.openUrl(this.pending.url); return this.pending.promise; }
    const verifier = b64url(crypto.randomBytes(48));
    const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
    const state = b64url(crypto.randomBytes(18));
    const server = http.createServer();
    await new Promise((res, rej) => { server.once('error', rej); server.listen(0, '127.0.0.1', res); });
    const redirect = `http://127.0.0.1:${server.address().port}`;
    const url = this.ep.auth + '?' + new URLSearchParams({
      client_id: this.config.clientId, redirect_uri: redirect, response_type: 'code', scope: SCOPES.join(' '),
      code_challenge: challenge, code_challenge_method: 'S256', state, access_type: 'offline', prompt: 'consent'
    }).toString();
    let finish;
    const promise = new Promise((resolve, reject) => { finish = (err, v) => (err ? reject(err) : resolve(v)); });
    let over = false;
    const done = (err, val) => {
      if (over) return;
      over = true; clearTimeout(timer);
      setTimeout(() => { try { server.close(); } catch {} }, 300);
      this.pending = null;
      this.emit('status', this.status());
      finish(err, val);
    };
    const timer = setTimeout(() => done(userErr('Google izni zaman aşımına uğradı. Tekrar dene.')), timeoutMs);
    server.on('request', async (req, res) => {
      const send = (title, text) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(page(title, text)); };
      let u; try { u = new URL(req.url, redirect); } catch { res.writeHead(400); res.end(); return; }
      if (u.pathname !== '/' || over) { res.writeHead(404); res.end(); return; }
      if (u.searchParams.get('state') !== state) { send('Bağlanamadı', 'Bu istek NomadApp’ten gelmedi. Uygulamaya dönüp tekrar dene.'); return; }
      const err = u.searchParams.get('error');
      if (err) {
        send('İzin verilmedi', 'NomadApp’e dönebilirsin.');
        done(userErr(err === 'access_denied' ? 'Google izni verilmedi.' : 'Google bağlantısı kurulamadı (' + err + ').'));
        return;
      }
      try {
        const tok = await this.tokenRequest({ grant_type: 'authorization_code', code: u.searchParams.get('code') || '', code_verifier: verifier, redirect_uri: redirect });
        if (!tok.refresh_token) throw userErr('Google kalıcı izin vermedi. Tekrar dene.');
        if (!hasDrive(tok.scope)) throw userErr('Drive izni verilmedi. Tekrar dene; Google sayfasında Drive kutularının hepsini işaretle.');
        if (!emailOf(tok.id_token)) throw userErr('Google hesabının e-posta adresi alınamadı. Tekrar dene.');
        this.auth = { refreshToken: tok.refresh_token, accessToken: tok.access_token || '', expiresAt: Date.now() + (Number(tok.expires_in || 3600) - 60) * 1000, email: emailOf(tok.id_token) };
        this.save();
        send('Bağlandı ✓', 'Google hesabın NomadApp’e bağlandı. Bu sekmeyi kapatıp uygulamaya dönebilirsin.');
        done(null, this.status());
        this.emit('connected', this.status());
      } catch (e) {
        send('Bağlanamadı', 'NomadApp’e dönüp tekrar dene.');
        done(e.userError ? e : userErr('Google bağlantısı kurulamadı: ' + (e.message || e)));
      }
    });
    this.pending = { url, promise };
    this.emit('status', this.status());
    this.openUrl(url);
    return promise;
  }
  cancel() { if (this.pending) this.pending = null; this.emit('status', this.status()); }

  async tokenRequest(params) {
    const body = new URLSearchParams({ client_id: this.config.clientId, ...(this.config.clientSecret ? { client_secret: this.config.clientSecret } : {}), ...params });
    const res = await this.fetch(this.ep.token, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString(), ...(AbortSignal.timeout ? { signal: AbortSignal.timeout(this.timeoutMs) } : {}) });
    let j = {}; try { j = await res.json(); } catch {}
    if (!res.ok) throw Object.assign(new Error(j.error_description || j.error || ('HTTP ' + res.status)), { code: j.error || '' });
    return j;
  }
  // Drive çağrıları için geçerli erişim jetonu (gerekirse kalıcı izinle yenilenir)
  async token() {
    if (!this.connected()) throw userErr('Google hesabı bağlı değil.');
    if (this.auth.accessToken && Date.now() < this.auth.expiresAt) return this.auth.accessToken;
    const rt = this.auth.refreshToken;
    if (!this.refreshing || this.refreshing.rt !== rt) {   // arada başka hesapla girildiyse eskisinin yanıtı beklenmez
      const p = (async () => {
        try {
          const tok = await this.tokenRequest({ grant_type: 'refresh_token', refresh_token: rt });
          if (!this.auth || this.auth.refreshToken !== rt) throw userErr('Google hesabı değişti.');
          this.auth = { ...this.auth, accessToken: tok.access_token, expiresAt: Date.now() + (Number(tok.expires_in || 3600) - 60) * 1000 };
          this.save();
          return this.auth.accessToken;
        } catch (e) {
          if ((e.code === 'invalid_grant' || e.code === 'unauthorized_client') && this.auth && this.auth.refreshToken === rt) {   // izin geri alındı ya da süresi doldu
            this.auth = null;
            try { this.store && this.store.clear && this.store.clear(); } catch {}
            this.emit('status', this.status());
            this.emit('revoked');
            throw userErr('Google bağlantısı düştü; tekrar bağlan.');
          }
          throw e;
        } finally { if (this.refreshing && this.refreshing.p === p) this.refreshing = null; }
      })();
      this.refreshing = { rt, p };
    }
    return this.refreshing.p;
  }
  invalidate() { if (this.auth) this.auth.expiresAt = 0; }
  // Yalnızca bu bilgisayardan çıkar. İzin Google'da geri alınmaz: o, aynı hesaptaki telefonu da çıkarırdı.
  async disconnect() {
    this.auth = null;
    try { this.store && this.store.clear && this.store.clear(); } catch {}
    this.emit('status', this.status());
  }
}

module.exports = { GoogleAuth, SCOPES, emailOf };
