# Sidenote

(eski adı Kenar Notları)

Ekranın kenarına yapışan, her zaman üstte duran not çubuğu (Windows, Electron).

## Kurulum (ekip için)

Kurulum dosyası GitHub'daki son sürümden indirilir:

`https://github.com/KULLANICI_ADI/sidenote/releases/latest/download/Sidenote-Setup.exe`

(`KULLANICI_ADI` yerine deponun sahibinin GitHub adı gelir.) Windows "bilgisayarınızı korudu" derse **Ek bilgi → Yine de çalıştır**. Bu uyarı yalnızca ilk kurulumda çıkar.

Kurulu Sidenote yeni sürümleri kendiliğinden indirir. İndirme bitince "Sidenote x.y.z hazır · Yeniden başlat" bildirimi çıkar; basılmazsa güncelleme uygulama kapanırken kurulur. Elle denetlemek için ⚙ → **Sürüm** → **Güncellemeleri denetle** ya da tepsi simgesi → **Güncellemeleri denetle**.

## Yeni sürüm yayınlama

1. `package.json` içindeki `"version"` değerini artır (örnek: `1.3.0` → `1.3.1`).
2. Değişiklikleri GitHub'a gönder (GitHub Desktop: **Commit to main** → **Push origin**).
3. GitHub, `.github/workflows/release.yml` ile kurulum dosyasını kendi bilgisayarlarında oluşturur ve sürümü yayınlar (5-10 dakika). İlerlemeyi deponun **Actions** sekmesinde görebilirsin.

Sürüm numarası artırılmadan gönderilen değişiklikler yayınlanmaz; depoda durur ve bir sonraki sürüme girer.

## Geliştirme (kendi bilgisayarında çalıştırma)

1. Node.js LTS kurulu olmalı: https://nodejs.org
2. `Kur_ve_Baslat.bat` dosyasına çift tıkla. İlk çalıştırmada paketler indirilir. Geliştirme sürümü kendini güncellemez.
3. Kurulum dosyasını kendi bilgisayarında oluşturmak istersen `Exe_Olustur.bat` dosyasını çalıştır. Çıktılar `dist` klasörüne yazılır.

## Kullanım

| Ne | Nasıl |
|---|---|
| Çubuğu taşı | Üstteki **⠿** tutamacını sürükleyip herhangi bir ekranda herhangi bir yere bırak. Kenara 70 px'ten yakın bırakırsan kenara yapışır. |
| Ekran seç | ⚙ → Ekran 1/2/3, ya da tepsi simgesi → Ekran. "Ekran numaralarını göster" ile hangisinin hangisi olduğunu görebilirsin. |
| Notları aç | Sekmeye tıkla. Panel açık kalır, ✕ ya da aynı sekmeye tıklayınca kapanır. 📌'yi kapatırsan fare çekilince kendiliğinden kapanır. |
| Yapılacak listesi | Satırı `[ ] ` ile başlat ya da "☐ Liste" butonunu kullan. Liste satırında Enter'a basınca yeni madde açılır. |
| Kod bloğu | Notta **</>** butonu ya da ```` ``` ```` ile başlayıp ```` ``` ```` ile biten satırlar. Bloğun **Kopyala** butonu içeriği panoya alır. Satır içinde `` `komut` `` yazarsan tıklayınca kopyalanır. |
| Linkler | http(s) ile başlayan adresler tıklanabilir, tarayıcıda açılır. |
| Yapışkan not | Notun altındaki yapışkan not ikonu: not her zaman üstte duran küçük bir pencerede açılır. Orada düzenleyip maddeleri işaretleyebilirsin, panelle anlık eşitlenir. Konumu hatırlanır. Kapatmak notu silmez. |
| Yazı tipi ve boyutu | ⚙ → **Panel yazısı** ve **Yapışkan not yazısı**: 6 yazı tipi (Segoe, El yazısı, Ink Free, Georgia, Bahnschrift, Cascadia) ve 10–28 px boyut. Yapışkan notun üstündeki **A− / A+** butonları tüm yapışkan notların boyutunu değiştirir. |
| Çubuğu sabitle | Çubuğun üstündeki raptiye: sabitliyken kenara küçülmez, sekme başlıkları hep görünür. Tekrar basınca fare çekilince küçülür. |
| Liste | "Liste" ile yapılacak listesi aç. Kutuya tıklamak işaretler, maddenin yazısına tıklamak o satırı düzenler, en alttaki **+ Madde ekle** yeni madde açar. Boş bırakılan maddeler kendiliğinden silinir. |
| Tema | ⚙ → Tema: **Kağıt** (varsayılan) ya da **Koyu**. |
| Renkler | Sekmeye sağ tık → 16 hazır renk ya da en sondaki gökkuşağı kutusundan istediğin renk. Koyu renklerde yazılar kendiliğinden açık renge döner. |
| Üst kenar | Çubuğu sürükleyip ekranın tepesine bırak ya da ⚙ / tepsi → Konum: **Üst**. Çubuk yatay olur, panel aşağı açılır. Sekmeler sığmazsa tekerlekle kaydır. |
| Oyun modu | Çubuktaki oyun kolu ikonu, ⚙ ya da tepsi. Açıkken çubuk ancak fare kenarda 1,5 sn bekleyince açılır (kulakçık bu sürede yavaşça büyür); o zamana kadar tıklamalar oyuna geçer ve çubuk oyunun önüne çekilmez. |
| Sekme düzenle | Sekmeye sağ tıkla: ad, renk, silme. Sekmeleri sürükleyerek sıralayabilirsin. |
| Hızlı not | `Ctrl+Alt+N` (Tab: sekme değiştir, Enter: kaydet) |
| Aç/kapat | `Ctrl+Alt+Space` |
| Ara | `Ctrl+K` ya da 🔍 |
| Nota resim ekle | Resmi nota sürükle, ya da not düzenlerken `Ctrl+V`. Panel odakta değilse notun altındaki **📋 Resim yapıştır** butonunu kullan. Resmi boş alana ya da sekmeye bırakırsan yeni not olur. |
| Küçük resim boyutu | Notun resim başlığındaki **− / +** (satırda 5 / 3 / 2 / 1 resim). |
| Büyük görme | Resme tıkla: ayrı pencerede açılır. Tekerlek ya da − / + ile büyüt-küçült, sürükleyerek kaydır, çift tık ya da `0` ile sığdır, `%` yazısına tıkla ya da `1` ile gerçek boyut. Pencereyi üst çubuktan taşıyıp kenarından boyutlandırabilirsin. |
| Resmi kaldır | Resme sağ tıkla (Geri al ile geri gelir). |

## Şirket notları (ekiple ortak)

Çubuğun üstündeki **kişi / bina** simgesi kişisel notlarla şirket notları arasında geçiş yapar. Şirket sayfasındayken çubuğun kenarı mavi olur ve panel başlığında **ŞİRKET** yazar.

- Şirket notları ekibin ortak Firebase projesinde durur. Biri yazdığında not birkaç saniye içinde herkeste görünür.
- Biri bir notu düzenlerken not başkalarına kilitlenir ve üzerinde "Ahmet düzenliyor" yazar.
- Her notun altında son değiştirenin adı görünür.
- İnternet yokken yazılanlar bekler ve bağlantı gelince gönderilir.
- Kişisel notlar Firebase'e hiç gitmez.
- Hesap gerekmez: ekibi kuran kişi Firebase kodunu yapıştırır, Sidenote gizli bir ekip kodu (`SN2:…`) üretir. Bu kodu yapıştırıp adını yazan ekibe katılır. Kodu yalnızca ekibinle paylaş.
- Ekibe katılım için ⚙ → **Şirket notları** → **Davet mesajını kopyala**: indirme bağlantısı, 3 adım ve ekip kodu tek mesajda.
- Kurulum için `firebase/FIREBASE_KURULUM.md` dosyasına bak. Bu kurulumu yalnızca ekibi kuran kişi bir kez yapar.

## Claude ile kullanım (MCP)

Claude notlarını okuyup düzenleyebilir: "Unreal sekmesine şu maddeleri ekle", "shader maddesini bitti işaretle", "notlarımda LOD geçenleri bul" gibi.

1. ⚙ → **Claude bağlantısı** anahtarını aç. Uygulama, Claude masaüstü ayarına `kenar-notlari` girdisini kendisi yazar (diğer girdilere dokunmaz, önce `claude_desktop_config.kenar-yedek.json` yedeğini alır).
2. Claude uygulamasını tamamen kapat (saatin yanındaki tepsi simgesinden de) ve yeniden aç. Bu sadece ilk açışta ya da uygulamanın yeri değişince gerekir.

- Anahtar kapalıyken Claude notlara hiçbir şekilde erişemez (ne okuyabilir ne yazabilir). Kapatmak anında etkilidir.
- Bağlantı uygulamanın kendi exe'si ile çalışır: Node.js ya da proje klasörü gerekmez.
- Sidenote açıksa değişiklikler panelde anında görünür. Kapalıysa dosyaya yazılır, uygulama açılınca görünür.
- Yerel bağlantı sadece bu bilgisayardan (127.0.0.1) ve her açılışta değişen bir anahtarla çalışır.
- Araçlar: list_tabs, list_notes, get_note, search_notes, add_note, update_note, set_task, move_note, delete_note, add_tab, update_tab, open_sticky.
- `Claude_Baglantisini_Kur.bat` eski yöntemdir (Node.js ile proje klasöründen çalıştırır); artık gerek yok.

## Veriler

Ad Sidenote olsa da veri klasörü eski adla kalıyor, böylece notlar taşınmadan aynen kullanılıyor.


- Notlar: `%APPDATA%\KenarNotlari\notes.json`
- Eklenen resimler: `%APPDATA%\KenarNotlari\images`
- Açık resim pencereleri ve konumları uygulama yeniden açıldığında geri gelir
- Her gün otomatik yedek alınır ve son 7 yedek saklanır: `backups\notes-YYYY-MM-DD.json`
- Şirket notlarındaki adın ve oturum: `%APPDATA%\KenarNotlari\company-auth.json` (Windows'un kendi şifrelemesiyle saklanır). Şirket notlarının çevrimdışı kopyası: `company-cache.json`
- ⚙ → "Veri klasörünü değiştir…" ile notları OneDrive veya Dropbox klasörüne taşıyabilirsin. Aynı dosyayı iki bilgisayarda **aynı anda** açık tutma.

## Dosyalar

- `src/main.js`: pencere, ekran yerleşimi, sürükleme, tepsi, kısayollar, kayıt
- `src/dock.html / dock.js / style.css`: çubuk ve panel arayüzü
- `src/quick.html / quick.js`: hızlı not penceresi
- `src/ref.html / ref.js`: resim görüntüleme penceresi
- `src/sticky.html / sticky.js`: yapışkan not penceresi
- `src/render.js / note.css`: not metnini (madde, kod bloğu, link) çizen ortak kod
- `src/icons.js`: arayüz ikonları
- `src/ops.js`: not işlemleri (uygulama ve Claude bağlantısı ortak kullanır)
- `mcp/server.js`: Claude için MCP sunucusu · `mcp/install.js`: Claude ayarına ekleyen betik
- `src/preload.js`: arayüz ile ana süreç arasındaki köprü
- `src/company.js`: şirket notları senkronu (Firebase giriş + Realtime Database, canlı akış, kilit, çevrimdışı kuyruk)
- `firebase/database.rules.json`: Firebase güvenlik kuralları · `firebase/FIREBASE_KURULUM.md`: kurulum rehberi
- `.github/workflows/release.yml`: GitHub'da kurulum dosyasını oluşturup sürümü yayınlayan otomatik iş
