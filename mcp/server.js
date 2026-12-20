#!/usr/bin/env node
// NomadApp (eski adı Kenar Notları) MCP sunucusu — Claude'un notları okuyup düzenleyebilmesi için.
// Bağımlılık yok: sadece Node.js. Claude masaüstü uygulaması bunu stdio üzerinden çalıştırır.
//  - NomadApp açıksa: istekleri uygulamanın yerel bağlantısına iletir (değişiklik panelde anında görünür).
//  - Kapalıysa: notes.json dosyasını doğrudan okur/yazar (uygulama açılınca görür).
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const readline = require('readline');
const { run, prepare, MUTATING } = require('../src/ops.js');

const VERSION = '1.1.0';
const APPDATA = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
const userDir = process.env.KENAR_HOME || path.join(APPDATA, 'KenarNotlari');
const controlFile = path.join(userDir, 'control.json');
const settingsFile = path.join(userDir, 'settings.json');

const log = (...a) => process.stderr.write('[kenar-notlari] ' + a.join(' ') + '\n');
const userErr = msg => Object.assign(new Error(msg), { userError: true });

function readJSON(file, fallback) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } }
function writeJSONAtomic(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.mcp.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}
function notesFile() { const st = readJSON(settingsFile, {}); return path.join(st.dataDir || userDir, 'notes.json'); }
function alive(pid) { if (!pid) return false; try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }

// Uygulama açıksa ona sor. Açık değilse null döner.
function callApp(op, args) {
  return new Promise((resolve, reject) => {
    const c = readJSON(controlFile, null);
    if (!c || !c.port || !c.token) return resolve(null);
    const body = JSON.stringify({ op, args });
    const req = http.request({
      host: '127.0.0.1', port: c.port, path: '/api', method: 'POST', timeout: 8000,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), 'x-kenar-token': c.token }
    }, res => {
      let d = ''; res.setEncoding('utf8');
      res.on('data', x => { d += x; });
      res.on('end', () => { try { resolve(JSON.parse(d)); } catch (e) { reject(new Error('Uygulamadan anlaşılmayan yanıt')); } });
    });
    req.on('timeout', () => req.destroy(new Error('zaman aşımı')));
    req.on('error', e => {
      if (!alive(c.pid)) resolve(null); // uygulama kapanmış, eski control.json kalmış
      else reject(userErr('NomadApp açık görünüyor ama bağlantı kurulamadı (' + e.message + '). Uygulamayı yeniden başlatmayı dene.'));
    });
    req.end(body);
  });
}

async function exec(op, args) {
  if (readJSON(settingsFile, {}).claudeAccess === false)
    throw userErr('NomadApp\'ta Claude bağlantısı kapalı. Kullanıcı açmak isterse uygulamadaki ⚙ menüsünden "Claude bağlantısı" anahtarını açmalı.');
  const viaApp = await callApp(op, args);
  if (viaApp) {
    if (!viaApp.ok) throw userErr(viaApp.error || 'Bilinmeyen hata');
    return { result: viaApp.result, mode: 'app' };
  }
  if (op === 'open_sticky') throw userErr('Yapışkan not açmak için NomadApp uygulamasının açık olması gerekiyor.');
  const file = notesFile();
  const data = readJSON(file, null);
  if (!data) throw userErr('Not dosyası bulunamadı: ' + file + ' — NomadApp hiç açılmamış olabilir.');
  if (op === 'ping') return { result: { app: 'kapalı', file }, mode: 'file' };
  const a = MUTATING.has(op) ? prepare(op, args) : args;
  const result = run(data, op, a);
  if (MUTATING.has(op)) writeJSONAtomic(file, data);
  return { result, mode: 'file' };
}

// ---------- araçlar ----------
const S = (props, required = []) => ({ type: 'object', properties: props, required, additionalProperties: false });
const str = d => ({ type: 'string', description: d });
const TOOLS = [
  { name: 'list_tabs', description: 'NomadApp\'taki sekmeleri listeler (ad, renk, not sayısı, biten/toplam madde).',
    inputSchema: S({}), annotations: { readOnlyHint: true, title: 'Sekmeleri listele' } },
  { name: 'list_notes', description: 'Notları listeler (sabitlenenler önce, sonra en yeni). Sekme verilmezse hepsi. Her notun id\'si, metni, sekmesi, pano sütunu (Yapılacak / Yapılıyor / Bitti), etiketleri, hatırlatıcısı, resim sayısı ve madde durumu döner. Sütuna ya da etikete göre süzülebilir.',
    inputSchema: S({ tab: str('Sekme adı ya da id (isteğe bağlı)'), limit: { type: 'integer', minimum: 1, description: 'En fazla kaç not' },
      column: str('Yalnızca bu pano sütunu: Yapılacak, Yapılıyor ya da Bitti (isteğe bağlı)'), tag: str('Yalnızca bu etiketi taşıyanlar, ör. bug ya da #bug (isteğe bağlı)') }),
    annotations: { readOnlyHint: true, title: 'Notları listele' } },
  { name: 'get_note', description: 'Tek bir notu id ile getirir.',
    inputSchema: S({ id: str('Not id') }, ['id']), annotations: { readOnlyHint: true, title: 'Notu getir' } },
  { name: 'search_notes', description: 'Not metinlerinde (ve sekme adlarında) büyük/küçük harf duyarsız arama yapar.',
    inputSchema: S({ query: str('Aranacak metin'), tab: str('Sadece bu sekmede ara (isteğe bağlı)') }, ['query']), annotations: { readOnlyHint: true, title: 'Notlarda ara' } },
  { name: 'add_note', description: 'Yeni not ekler. Metin biçimi: "[ ] madde" yapılacak satırı, "[x] madde" bitmiş madde, ``` ile başlayıp biten satırlar kod bloğu, `satır içi kod`, http(s) linkleri tıklanabilir, #etiket renkli etiket olur (panoda etikete göre süzülür). Sekme verilmezse aktif sekmeye eklenir.',
    inputSchema: S({ text: str('Not metni'), tab: str('Sekme adı ya da id'), pinned: { type: 'boolean', description: 'En üste sabitle' },
      create_tab: { type: 'boolean', description: 'Sekme yoksa oluştur' } }, ['text']), annotations: { title: 'Not ekle' } },
  { name: 'update_note', description: 'Notu değiştirir: text tüm metni değiştirir, append metnin sonuna yeni satır olarak ekler, pinned sabitlemeyi açar/kapatır.',
    inputSchema: S({ id: str('Not id'), text: str('Yeni tam metin'), append: str('Sona eklenecek metin'), pinned: { type: 'boolean' } }, ['id']), annotations: { title: 'Notu düzenle' } },
  { name: 'set_task', description: 'Notun içindeki bir yapılacak maddesini işaretler ya da işareti kaldırır. item, madde metninin bir parçası olabilir.',
    inputSchema: S({ id: str('Not id'), item: str('Madde metni (tamamı ya da bir kısmı)'), done: { type: 'boolean', description: 'true: bitti, false: bitmedi (varsayılan true)' } }, ['id', 'item']), annotations: { title: 'Maddeyi işaretle' } },
  { name: 'set_column', description: 'Panoda kartı (notu) başka sütuna alır: Yapılacak, Yapılıyor ya da Bitti. Bitti notu tamamlar (bütün maddeler işaretlenir); Bitti\'den çıkarmak tamamlanmayı geri alır. Kart yeni sütununun en üstüne gelir.',
    inputSchema: S({ id: str('Not id'), column: str('Yapılacak, Yapılıyor ya da Bitti') }, ['id', 'column']), annotations: { title: 'Panoda sütun değiştir' } },
  { name: 'set_reminder', description: 'Nota hatırlatıcı kurar ya da kaldırır. Zamanı gelince NomadApp Windows bildirimi gösterir, tıklayınca not açılır. Zamanı kullanıcının saat dilimiyle ISO biçiminde ver; kaldırmak için at boş bırak ya da null ver.',
    inputSchema: S({ id: str('Not id'), at: { type: ['string', 'null'], description: 'ISO zaman, ör. 2026-12-16T09:00:00+03:00; null: kaldır' } }, ['id']), annotations: { title: 'Hatırlatıcı kur' } },
  { name: 'move_note', description: 'Notu başka bir sekmeye taşır.',
    inputSchema: S({ id: str('Not id'), tab: str('Hedef sekme adı ya da id') }, ['id', 'tab']), annotations: { title: 'Notu taşı' } },
  { name: 'delete_note', description: 'Notu siler. Silinen notun metni yanıtta döner; günlük yedeklerde de kalır.',
    inputSchema: S({ id: str('Not id') }, ['id']), annotations: { destructiveHint: true, title: 'Notu sil' } },
  { name: 'add_tab', description: 'Yeni sekme ekler. Aynı adda sekme varsa onu döner. Renk: pembe, sarı, yeşil, mavi, mor, turuncu, gri, turkuaz ya da #rrggbb.',
    inputSchema: S({ name: str('Sekme adı (en fazla 24 karakter)'), color: str('Renk (isteğe bağlı)') }, ['name']), annotations: { title: 'Sekme ekle' } },
  { name: 'update_tab', description: 'Sekmenin adını ya da rengini değiştirir.',
    inputSchema: S({ tab: str('Sekme adı ya da id'), name: str('Yeni ad'), color: str('Yeni renk') }, ['tab']), annotations: { title: 'Sekmeyi düzenle' } },
  { name: 'open_sticky', description: 'Notu ekranda her zaman üstte duran yapışkan not olarak açar. Uygulama açık olmalı.',
    inputSchema: S({ id: str('Not id') }, ['id']), annotations: { title: 'Yapışkan not olarak aç' } }
];

async function callTool(name, args) {
  if (!TOOLS.some(t => t.name === name)) throw userErr('Bilinmeyen araç: ' + name);
  const { result, mode } = await exec(name, args || {});
  let text = JSON.stringify(result, null, 2);
  if (mode === 'file' && MUTATING.has(name)) text += '\n\n(NomadApp kapalıydı; değişiklik dosyaya yazıldı, uygulama açılınca görünecek.)';
  return { content: [{ type: 'text', text }] };
}

// ---------- JSON-RPC (MCP stdio) ----------
const SUPPORTED = ['2025-06-18', '2025-03-26', '2024-11-05'];
const send = msg => process.stdout.write(JSON.stringify(msg) + '\n');

async function handle(msg) {
  const { id, method, params } = msg;
  const isRequest = id !== undefined && id !== null;
  try {
    let result;
    switch (method) {
      case 'initialize': {
        const v = params && params.protocolVersion;
        result = {
          protocolVersion: SUPPORTED.includes(v) ? v : SUPPORTED[0],
          capabilities: { tools: {} },
          serverInfo: { name: 'kenar-notlari', title: 'NomadApp', version: VERSION },
          instructions: 'NomadApp (eski adları Sidenote ve Kenar Notları) kullanıcının masaüstü not uygulaması. Not düzenlemeden önce list_notes ya da search_notes ile doğru notun id\'sini bul. Kullanıcı açıkça istemedikçe not silme. Her sekme panoda Yapılacak / Yapılıyor / Bitti sütunlarında görünür: sütun değiştirmek için set_column, hatırlatıcı için set_reminder kullan.'
        };
        break;
      }
      case 'ping': result = {}; break;
      case 'tools/list': result = { tools: TOOLS }; break;
      case 'tools/call':
        try { result = await callTool(params && params.name, params && params.arguments); }
        catch (e) {
          if (!e.userError) log('hata:', e.stack || e.message);
          result = { content: [{ type: 'text', text: e.userError ? e.message : 'Beklenmeyen hata: ' + e.message }], isError: true };
        }
        break;
      default:
        if (!isRequest) return; // bildirimler (notifications/initialized vb.) yanıt istemez
        return send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Desteklenmeyen yöntem: ' + method } });
    }
    if (isRequest) send({ jsonrpc: '2.0', id, result });
  } catch (e) {
    log('hata:', e.stack || e.message);
    if (isRequest) send({ jsonrpc: '2.0', id, error: { code: -32603, message: e.message } });
  }
}

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', line => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON ayrıştırılamadı' } }); }
  if (Array.isArray(msg)) msg.forEach(handle); else handle(msg);
});
rl.on('close', () => process.exit(0));
log('hazır, veri klasörü:', userDir);
