// Telefon uygulamasının web dosyalarını www/ klasörüne toplar (Capacitor bunu APK'ya koyar).
// Ortak dosyalar masaüstüyle aynı: src/company.js (eşitleme), src/drive.js (İkonlarım), src/iconview.js (ikonlar), src/render.js, src/icons.js.
// Kullanım: node mobile/build-web.js
'use strict';
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..'), www = path.join(__dirname, 'www');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
fs.rmSync(www, { recursive: true, force: true });
fs.mkdirSync(www, { recursive: true });
const copy = (from, to) => fs.copyFileSync(from, path.join(www, to || path.basename(from)));
for (const f of ['index.html', 'mobile.css', 'mobile.js', 'logo.png']) copy(path.join(__dirname, 'web', f));
for (const f of ['icons.js', 'render.js', 'iconview.js', 'iconview.css', 'theme.css']) copy(path.join(root, 'src', f));
// company.js tarayıcıda kendi kapsamında çalışsın (masaüstündeki sabit adlar başka dosyalarla çakışmasın)
const company = fs.readFileSync(path.join(root, 'src', 'company.js'), 'utf8');
fs.writeFileSync(path.join(www, 'company.js'), '(function () {\n' + company + '\n})();\n');
// drive.js: İkonlarım'ın Google Drive deposu (masaüstüyle aynı kod)
fs.writeFileSync(path.join(www, 'drive.js'), '(function () {\n' + fs.readFileSync(path.join(root, 'src', 'drive.js'), 'utf8') + '\n})();\n');
// Capacitor çalışma zamanı (telefon özellikleri: bildirim, paylaş, geri tuşu). Paketleyici kullanmadığımız için
// @capacitor/core'un hazır betiğini kopyalıyoruz. Tarayıcı testlerinde yoksa boş bırakılır; APK derlenirken (--native) zorunlu.
const coreDir = path.join(__dirname, 'node_modules', '@capacitor', 'core', 'dist');
const iife = path.join(coreDir, 'capacitor.js'), cjs = path.join(coreDir, 'index.cjs.js');
if (fs.existsSync(iife)) copy(iife, 'capacitor.js');
else if (fs.existsSync(cjs)) fs.writeFileSync(path.join(www, 'capacitor.js'), '(function () { var exports = {}, module = { exports: exports };\n' + fs.readFileSync(cjs, 'utf8') + '\nwindow.capacitorExports = module.exports; })();\n');
else if (process.argv.includes('--native')) { console.error('HATA: @capacitor/core bulunamadı (önce mobile klasöründe npm install)'); process.exit(1); }
else fs.writeFileSync(path.join(www, 'capacitor.js'), '/* tarayıcıda deneme: Capacitor yok */\n');
const repo = process.env.GITHUB_REPOSITORY || process.env.NOMAD_REPO || 'faruksirin9/Sidenot';
fs.writeFileSync(path.join(www, 'version.js'), `window.NOMAD = ${JSON.stringify({ version: pkg.version, repo })};\n`);
console.log(`www hazır: NomadApp ${pkg.version} (${repo})`);
