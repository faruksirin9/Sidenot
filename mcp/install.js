// Claude masaüstü uygulamasının ayar dosyasına Sidenote MCP girdisini ekler.
// Mevcut girdilere (ör. Unreal) dokunmaz, önce yedek alır.
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');

const server = path.resolve(__dirname, 'server.js');
const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');

// Normal kurulum %APPDATA%\Claude; Microsoft Store kurulumu Packages\Claude_*\LocalCache\Roaming\Claude kullanır
function candidates() {
  const list = [path.join(appData, 'Claude', 'claude_desktop_config.json')];
  try {
    const pk = path.join(localAppData, 'Packages');
    for (const d of fs.readdirSync(pk)) if (/^Claude_/i.test(d)) list.push(path.join(pk, d, 'LocalCache', 'Roaming', 'Claude', 'claude_desktop_config.json'));
  } catch {}
  try {
    const cd = path.join(localAppData, 'Claude-Data');
    for (const d of fs.readdirSync(cd)) {
      const f = path.join(cd, d, 'claude_desktop_config.json');
      if (/^claude_/i.test(d) && fs.existsSync(f)) list.push(f);
    }
  } catch {}
  return list;
}

// Store paketi varsa oraya da yaz (dosya henüz yoksa bile): Store sürümü ayarı oradan okur
const targets = candidates();

for (const file of targets) {
  let cfg = {};
  if (fs.existsSync(file)) {
    const raw = fs.readFileSync(file, 'utf8');
    try { cfg = raw.trim() ? JSON.parse(raw) : {}; }
    catch (e) {
      console.error(`\n[HATA] ${file} okunamadı (geçersiz JSON): ${e.message}`);
      console.error('Dosyaya dokunmadım. Claude > Ayarlar > Developer > Edit Config ile açıp düzeltebilirsin.');
      process.exitCode = 1; continue;
    }
    const backup = file.replace(/\.json$/, `.yedek-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    fs.copyFileSync(file, backup);
    console.log('Yedek alındı: ' + backup);
  }
  cfg.mcpServers = cfg.mcpServers || {};
  const before = JSON.stringify(cfg.mcpServers['kenar-notlari'] || null);
  cfg.mcpServers['kenar-notlari'] = { command: process.execPath, args: [server] };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2), 'utf8');
  console.log((before === 'null' ? 'Eklendi: ' : 'Güncellendi: ') + file);
  console.log('Diğer sunucular korunuyor: ' + (Object.keys(cfg.mcpServers).filter(k => k !== 'kenar-notlari').join(', ') || '(yok)'));
}
console.log('\nŞimdi Claude uygulamasını TAMAMEN kapat (saatin yanındaki tepsi simgesinden de) ve yeniden aç.');
