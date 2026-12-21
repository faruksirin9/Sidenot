// Capacitor'ın oluşturduğu Android projesini NomadApp'e göre ayarlar.
// GitHub Actions'ta `npx cap add android`'den sonra çalışır: sürüm numarası, simgeler, açılış ekranı, imza, Google girişi.
// İmza bilgileri yalnızca ortam değişkenlerinden okunur (GitHub Secrets); depoya hiçbir anahtar girmez.
'use strict';
const fs = require('fs'), path = require('path');
const here = __dirname, root = path.resolve(here, '..');
const app = path.join(here, 'android', 'app');
const fail = msg => { console.error('HATA: ' + msg); process.exit(1); };
if (!fs.existsSync(app)) fail('android klasörü yok (önce: npx cap add android)');
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const [ma, mi, pa] = version.split('.').map(n => parseInt(n, 10) || 0);
const versionCode = ma * 1000000 + mi * 1000 + pa;   // her sürümde büyümeli, yoksa telefon güncellemeyi kurmaz

// 1) sürüm ve imza (app/build.gradle)
const gradleP = path.join(app, 'build.gradle');
let g = fs.readFileSync(gradleP, 'utf8');
if (!/versionCode\s*=?\s*\d+/.test(g)) fail('build.gradle: versionCode bulunamadı');
g = g.replace(/versionCode(\s*=?\s*)\d+/, `versionCode$1${versionCode}`);
g = g.replace(/versionName(\s*=?\s*)"[^"]*"/, `versionName$1"${version}"`);
if (process.env.ANDROID_KEYSTORE_PATH) {
  if (!/buildTypes\s*\{[\s\S]*?release\s*\{/.test(g)) fail('build.gradle: buildTypes › release bulunamadı');
  g = g.replace(/buildTypes\s*\{/, `signingConfigs {
        release {
            storeFile = file(System.getenv("ANDROID_KEYSTORE_PATH"))
            storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias = System.getenv("ANDROID_KEY_ALIAS")
            keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
        }
    }
    buildTypes {`);
  g = g.replace(/(buildTypes\s*\{[\s\S]*?release\s*\{)/, '$1\n            signingConfig = signingConfigs.release');
}
fs.writeFileSync(gradleP, g);

// 2) simgeler, bildirim simgesi, açılış ekranı (mobile/res → app/src/main/res)
const res = path.join(app, 'src', 'main', 'res');
for (const d of fs.readdirSync(res)) {
  const f = path.join(res, d, 'splash.png');   // Capacitor'ın varsayılan açılış resmi yerine bizimki
  if (fs.existsSync(f)) fs.rmSync(f);
}
fs.cpSync(path.join(here, 'res'), res, { recursive: true });

// 3) Android 12+ açılış ekranının zemini de koyu olsun (tema bulunamazsa dokunma)
const stylesP = path.join(res, 'values', 'styles.xml');
if (fs.existsSync(stylesP)) {
  let s = fs.readFileSync(stylesP, 'utf8');
  const re = /(<style\s+name="AppTheme\.NoActionBarLaunch"\s+parent="Theme\.SplashScreen"\s*>)/;
  if (re.test(s) && !s.includes('windowSplashScreenBackground')) {
    s = s.replace(re, '$1\n        <item name="windowSplashScreenBackground">@color/nomad_splash_bg</item>');
    fs.writeFileSync(stylesP, s);
  }
}

// 4) ekip kodu telefon yedeğine (Google yedekleme) girmesin
const manP = path.join(app, 'src', 'main', 'AndroidManifest.xml');
let m = fs.readFileSync(manP, 'utf8');
m = m.replace('android:allowBackup="true"', 'android:allowBackup="false"');
// tek dokunuşla güncelleme: indirilen APK'nın kurulum penceresini açabilmek için (Android ilk seferde ayrıca izin sorar)
if (!m.includes('REQUEST_INSTALL_PACKAGES')) m = m.replace(/(<application\b)/, '<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />\n    $1');
fs.writeFileSync(manP, m);

// 5) kendi küçük eklentilerimiz: "Google ile bağlan" (Kişisel; Google Play hizmetleri) ve tek dokunuşla güncelleme
const appId = JSON.parse(fs.readFileSync(path.join(here, 'capacitor.config.json'), 'utf8')).appId;
const javaDir = path.join(app, 'src', 'main', 'java', ...appId.split('.'));
if (!fs.existsSync(path.join(javaDir, 'MainActivity.java'))) fail('MainActivity.java bulunamadı: ' + javaDir);
for (const f of ['NomadGooglePlugin.java', 'NomadUpdatePlugin.java']) fs.copyFileSync(path.join(here, 'native', f), path.join(javaDir, f));
fs.writeFileSync(path.join(javaDir, 'MainActivity.java'), `package ${appId};

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NomadGooglePlugin.class);
        registerPlugin(NomadUpdatePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
`);
g = fs.readFileSync(gradleP, 'utf8');
if (!/\ndependencies\s*\{/.test(g)) fail('build.gradle: dependencies bulunamadı');
if (!g.includes('play-services-auth')) g = g.replace(/\ndependencies\s*\{/, '\ndependencies {\n    implementation "com.google.android.gms:play-services-auth:21.3.0"');
fs.writeFileSync(gradleP, g);

console.log(`Android projesi hazır: NomadApp ${version} (versionCode ${versionCode})` + (process.env.ANDROID_KEYSTORE_PATH ? ', imzalı' : ', İMZASIZ'));
