<img src="src/logo.png" alt="Nomad Realms" width="72">

# NomadApp

(eski adları Sidenote ve Kenar Notları)

Windows için not ve pano uygulaması (Electron). 2.0'dan beri normal bir uygulama penceresi: solda menü, sağda her sekmenin bir sütun olduğu pano (Trello gibi). İsteyen eski görünümü, ekranın kenarındaki ince raydan açılan paneli de seçebilir.

3.0'dan beri Android uygulaması da var (APK). Telefonda ekip notları, İkonlar, Kişisel › İkonlarım (3.2) ve kişisel notlar (3.3) bulunur; veriler bilgisayardakiyle aynı yerden gelir. Ayrıntılar: [Android (telefon)](#android-telefon).

## Giriş: Google hesabı (3.4)

3.4'ten itibaren NomadApp'e (bilgisayar ve telefon) **Google ile giriş** yapılır. Ekipte görünen adın Google hesabına bağlıdır ve Drive'ında saklanır; bilgisayarda ve telefonda aynı Google hesabıyla girersen ikisi otomatik olarak aynı kişi sayılır, ad yazıp eşleştirmen gerekmez. Ad, Ayarlar'dan değiştirilir ve öbür cihaza da geçer. Ekibe katılmak için ekip kodu yine bir kez yapıştırılır. Ekipteki herkesin (ör. Ferdi) kendi Google hesabıyla giriş yapması gerekir.

## Kurulum (ekip için)

Kurulum dosyası GitHub'daki son sürümden indirilir:

`https://github.com/faruksirin9/Sidenot/releases/latest/download/NomadApp-Setup.exe`

Windows "bilgisayarınızı korudu" derse **Ek bilgi → Yine de çalıştır**. Bu uyarı yalnızca ilk kurulumda çıkar.

Kurulu NomadApp yeni sürümleri kendiliğinden indirir. İndirme bitince "NomadApp x.y.z hazır · Yeniden başlat" bildirimi çıkar; basılmazsa güncelleme uygulama kapanırken kurulur. Hazır bir güncelleme varken sol alttaki ayarlar düğmesinde yeşil nokta görünür. Elle denetlemek için Ayarlar › **Hakkında** › **Güncellemeleri denetle** ya da tepsi simgesi → **Güncellemeleri denetle**.

Telefon (Android) için: `https://github.com/faruksirin9/Sidenot/releases/latest/download/NomadApp.apk`

## Yeni sürüm yayınlama

1. `package.json` içindeki `"version"` değerini artır (örnek: `1.3.0` → `1.3.1`).
2. Değişiklikleri GitHub'a gönder (GitHub Desktop: **Commit to main** → **Push origin**).
3. GitHub, `.github/workflows/release.yml` ile kurulum dosyasını kendi bilgisayarlarında oluşturur ve sürümü yayınlar (5-10 dakika). Ardından Android dosyası (`NomadApp.apk`) derlenip aynı sürüme eklenir (5-10 dakika daha). İlerlemeyi deponun **Actions** sekmesinde görebilirsin.

Sürüm numarası artırılmadan gönderilen değişiklikler yayınlanmaz; depoda durur ve bir sonraki sürüme girer.

## Geliştirme (kendi bilgisayarında çalıştırma)

1. Node.js LTS kurulu olmalı: https://nodejs.org
2. `Kur_ve_Baslat.bat` dosyasına çift tıkla. İlk çalıştırmada paketler indirilir. Geliştirme sürümü kendini güncellemez.
3. Kurulum dosyasını kendi bilgisayarında oluşturmak istersen `Exe_Olustur.bat` dosyasını çalıştır. Çıktılar `dist` klasörüne yazılır.

## Uygulama penceresi (2.0; 2.1 ve 2.2'de yenilendi)

NomadApp açılınca normal bir pencere gelir: görev çubuğunda durur, `Alt+Tab` ile gelinir, istediğin ekrana taşınıp büyütülür; yeri ve boyutu hatırlanır.

| Ne | Nasıl |
|---|---|
| Üst çubuk | Ortada **Kartlarda ara** (`Ctrl+K` ya da `Ctrl+F`; `Esc` temizler). Arama bütün sütunlarda, katlanmış bitenler dahil arar. |
| Sol menü | Panolar: **Kişisel**, **Ekip**, **İkonlar**. Seçili panonun altında önce **Tümü** (bütün sütunlar yan yana), sonra sütunların adları başlık olarak (ör. Alibugra, Ferdi, Faruk; yanında açık kart sayısı), **Sütun ekle**, sonra görünümler: **Acil**, **Bana atananlar** (ekipte), **Bugün**, **Çöp kutusu**. Bir ada sağ tık: sütun seçenekleri. İkonlar'da gruplar ve **Bildirimler**. En altta profil satırı: adın ve çevrimiçi kişi sayısı; tıklayınca Ayarlar › Ekip açılır. Yanında **Ayarlar**. |
| Sütun sayfası | Sol menüde bir sütunun adına tıkla: o sütunun kartları durumlarına göre üç bölümde, her bölümde pencerenin genişliğine yan yana dizilir: **Yapılıyor**, **Yapılacak**, **Bitti** (katlı; tıkla: aç / katla). Kaç kart sığacağı Ayarlar › Görünüm › **Sütun genişliği**'ne göre. Kartı başka bir bölüme sürükle: durumu değişir (Yapılıyor boşken orada “kartı buraya sürükle” alanı durur; katlı Bitti'nin başlığına bırakınca kart biter, maddeleri işaretlenir); birkaç saniye **Geri al** ile geri döner. Bölümlerdeki sıra Tümü'deki sütunun sırası da olur (önce Yapılıyor, sonra Yapılacak). Başlıkta **Ekip ›** (tıklayınca Tümü), sütunun adı (çift tıkla: yeniden adlandır), ilerleme, **Kart ekle** (`Ctrl+N`) ve **⋯** (renk, ad, durum panosu, sil). Kartların ardındaki **Kart ekle** kutusu da yeni kart açar. Kartı tutup başka bir kartın soluna ya da sağına bırakarak sırasını değiştir. Kartı sol menüdeki başka bir adın üstüne bırakınca o sütuna taşınır (sona eklenir, **Geri al** ile geri gelir). Arama ve etiketler bu sütunun kartlarını süzer; eşleşen kart başka sütundaysa **göster** ile Tümü'de açılır. Açık sayfa pano başına hatırlanır: NomadApp yeniden açılınca ya da başka panodan dönünce aynı sayfa gelir; panonun adına tıklamak Tümü'ye döner. |
| Pano başlığı | Pano adı, ekipte çevrimiçi olanların küçük resimleri, ilerleme çubuğu (biten / toplam), sağda **Şablon** ve **Sütun** düğmeleri. Altında **Etiketler** çubuğu. |
| Sütunlar | Her sekme bir sütun; hepsi aynı genişlikte (Ayarlar › Görünüm › **Sütun genişliği**: Dar / Orta / Geniş). Sütunun üstünde sekmenin renginde ince bir şerit, başlıkta adı ve açık kart sayısı. Başlıktaki **«** sütunu ince bir şeride indirir (adı dikey yazılı kalır, tıklayınca açılır; seçim hatırlanır). |
| Kartlar | İlk satır kalın başlık, gerisi sönük yazı. Bitmiş maddeler gizlenir, yalnızca bekleyenler görünür (düzenlerken hepsi). Acil ve sabit kartın sağ üst köşesinde küçük simge. Altta rozetler: **Yapılıyor**, son tarih (yaklaşınca sarı, geçince kırmızı “gecikti”), hatırlatıcı, madde ilerlemesi (ör. 2/4) ve atanan kişinin baş harfleri. Son değişiklik zamanı rozetlerin üzerine gelince görünür. Uzun kart 9 satırda kısaltılır; altındaki **Devamı** bütününü açar. Açtığın ya da içine tıklayıp yazdığın kart, sen altındaki **Daralt**'a basana kadar açık kalır (bu bilgisayarda hatırlanır). |
| Kart düğmeleri | Kartın üzerine gelince yalnızca **tamamlandı** ve **⋯** çıkar. Kartın sağ üst köşesinde bu düğmelere (ve acil / sabit simgesine) yer ayrılır; yazı onların solunda biter, üstüne binmez. **⋯** menüsünde: sütunun üstüne sabitle, metni kopyala, yapışkan not olarak ekrana al, yazı tipi ve renk, madde, kod bloğu, panodaki resim, hatırlatıcı, başka sütuna taşı, acil, kişi ve son tarih, şablon, geçmiş, ekran arkadaşına gönder, sil. |
| Bitenler | Tamamlanan kartlar sütunun altında **Bitenler N** başlığı altında katlı durur; tıklayınca açılır (sütun başına hatırlanır). Arama yaparken bitenler de görünür. |
| Kart taşı | Kartı tutup sürükle: aynı sütunda sıra değişir, başka sütuna bırakınca o sekmeye taşınır. Bırakılan sıra kaydedilir (ekipte herkeste aynı). Sürüklenmemiş yeni kartlar (hızlı not, Claude, eski sürümler) sütunun üstünde görünür. |
| Kart ekle | Sütunun altındaki **Kart ekle** (ya da `Ctrl+N`, son kullandığın sütuna); boş bırakılan kart silinir. Acil görünümünde eklenen kart acil, Bana atananlar'da eklenen sana atanmış olur. **Şablon** şablondan kart açar. Sütuna metin ya da resim sürükleyip bırakmak da kart açar. |
| Sütun düzeni | Başlıktan tutup sürükleyerek sütunun yerini değiştir. Adına çift tıklayınca yeniden adlandırılır. **⋯**: renk, yeniden adlandır, **Durum panosunda aç** (Yapılacak / Yapılıyor / Bitti, ayrı pencere), sütunu sil. En sağdaki **Sütun ekle** ya da üstteki **Sütun** yeni sütun (sekme) açar. Fare tekerleği panoda sütunlar arasında yana kaydırır (kartların ve düğmelerin üstündeyken de). Düzenlediğin kartın sütununda aşağı-yukarı kaydırır; **Shift+tekerlek** imlecin altındaki sütunu aşağı-yukarı kaydırır. Bütün sütunlar ekrana sığıyorsa tekerlek sütunu aşağı-yukarı kaydırır. |
| Görünümler | **Acil**: acil işaretli açık kartlar. **Bana atananlar**: sana atanmış açık kartlar. **Bugün**: son tarihi ya da hatırlatıcısı bugün olan (ya da geçmiş) açık kartlar. Görünümde boş kalan sütunlar gizlenir; başlıktaki görünüm adının **✕**'i ya da **Tümü** hepsini geri getirir. |
| Kapat | Pencereyi kapatınca NomadApp tepside çalışmaya devam eder: hatırlatıcılar, ekip bildirimleri, yapışkan notlar sürer. `Ctrl+Alt+Space` ya da tepsi simgesi pencereyi öne getirir (öndeyken gizler). Tamamen kapatmak için tepsi simgesine sağ tıkla › **Çıkış**. |
| Kartın durumu | **Yapılacak**, **Yapılıyor**, **Bitti**. Sütun sayfasında kartı bölüme sürükle; Tümü'de kartın **⋯** menüsünde **Yapılıyor olarak işaretle** / **Yapılıyor’dan çıkar**; durum panosunda (sütunun ⋯ › Durum panosunda aç) sütunlar arasında sürükle. Yapılıyor kartlarında renkli “Yapılıyor” etiketi. Renkler: Ayarlar › Görünüm › **Durum renkleri** (Yapılacak, Yapılıyor, Bitti; **Varsayılan renklere dön** ile geri); durum panosunda, sayfa bölümlerinde, “Yapılıyor” etiketinde ve bitmiş kartın onay işaretinde kullanılır, yalnız bu bilgisayarda. |
| Kenar çubuğu | Eski görünüme geçiş: `Ctrl+Shift+G`, sol alttaki kenar çubuğu düğmesi (ayarların yanında), **⋯** menüsü › **Kenar çubuğuna geç**, Ayarlar › Görünüm ya da tepsi menüsü. Kenar çubuğundan geri dönmek için de `Ctrl+Shift+G` (panel açıkken) ya da **⋯** › **Uygulama penceresine geç**. Geçince yeni görünüm nasıl dönüleceğini bir kez söyler. Notlar ikisinde de aynı. |

## Kullanım (kenar çubuğu ve kartlar)

Kenar çubuğu seçildiyse NomadApp ekranın kenarında ince bir ray olarak durur. Fareyi raya getirip kısa bir an bekleyince panel açılır. Panelin solunda **Kişisel | Ekip** düğmesi ve sekmeler, sağında notlar var. Ayarlar da panelin içinde açılır.

| Ne | Nasıl |
|---|---|
| Paneli aç | Fareyi kenardaki raya getir (kısa bir an bekle) ya da `Ctrl+Alt+Space`. Raydaki renkli noktaya tıklarsan o sekme açılır. |
| Paneli kapat | ✕, `Esc` ya da `Ctrl+Alt+Space`. Başlıktaki raptiye kapalıysa panel fare çekilince kendiliğinden kapanır. |
| Not yaz | Üstteki **Bir şey yaz…** kutusuna yaz, `Enter`. Yeni satır: `Shift+Enter`. Kısayolla açınca kutu hazır bekler. |
| Yapılacak listesi | Kutudaki liste düğmesi: yazdığın her satır madde olur. Kutu boşken basarsan yeni liste açılır. Var olan bir nota liste eklemek için: notu yazarken alttaki çubukta **Madde** düğmesi (ya da `Ctrl+Shift+L`) imlecin olduğu satırı, seçiliyse bütün seçili satırları onay kutusuna çevirir; tekrar basınca düz yazıya döner (`- ` ile başlayan satırların işareti kalkar). **⋯ › Yapılacak maddesi ekle** notun sonuna yeni bir madde açar. Yapışkan notta da aynı düğme var. Notun içinde satır başına `[] ` yazınca da o satır onay kutusu olur. Maddede `Enter` yeni madde açar, boş maddede `Enter` listeden çıkar, madde başında `Backspace` kutuyu kaldırır. Yazarken de maddeler kutu olarak görünür. |
| Düzenle | Notun yazısına tıkla: imleç tıkladığın yere gelir, hemen yazabilirsin. Sürükleyerek ya da çift tıklayarak seçip üstüne yazabilirsin. Kutuya tıklamak yalnızca işaretler. Her şey yazdıkça kaydedilir; `Esc` ya da dışarı tıklamak düzenlemeyi bitirir. |
| Tamamlandı | Notun sağ alt köşesindeki yuvarlak onay düğmesi. Yapılacak listesi olan not, bütün maddeleri işaretlenince kendiliğinden tamamlanır; düğmeye basınca bütün maddeler işaretlenir, tekrar basınca önceki hâline döner. Bir maddenin işareti kaldırılınca not yeniden tamamlanmamış olur. Maddesiz not düğmeyle tamamlanır. Tamamlanan not yeşil çerçeveyle görünür. Soldaki sayı sekmedeki tamamlanan not / toplam not sayısıdır (ör. **2/5**); hepsi bitince yeşil olur. Ekip notlarında da herkes görür. |
| Geri al | `Ctrl+Z` geri alır, `Ctrl+Y` (ya da `Ctrl+Shift+Z`) yineler. Notun geçmişi uygulama açık kaldıkça durur; nottan çıkıp dönünce de çalışır. Yapışkan notta da aynı. |
| Nota özel yazı tipi ve renk | Notu yazarken altında bir çubuk çıkar: **yazı tipi** (bilgisayarındaki bütün yazı tipleri; aranabilir, üzerine gelince notta önizler) ve **Renk** (not rengi ve yazı rengi, ya da en sondaki kutudan istediğin renk). Yeni not yazarken de yazma kutusunun altındaki aynı çubuk çıkar. Notun **⋯** menüsünden de değiştirilebilir. Yazı rengi **Otomatik**'teyken her zaman okunaklıdır; seçtiğin yazı rengi notta okunmuyorsa aynı ton okunur hâle getirilir. Yapışkan not da notun kendi yazı tipini ve rengini kullanır. Ekip notlarında herkes aynı görünümü görür. |
| Not düğmeleri | Notun üzerine gelince çıkar: sabitle, kopyala, yapışkan not, **⋯** (kod bloğu, panodaki resmi ekle, başka sekmeye taşı, sil). Silme ve taşıma **Geri al** ile geri alınır. |
| Sekmeler | Sol sütunda; sayılar not ya da yapılacak sayısıdır. **+ Yeni sekme** ile ekle. Sağ tık ya da başlıktaki **⋯**: ad, renk, silme. Başlığa tıklayıp yazarak da adlandırabilirsin. Sürükleyerek sırala. Boş sekme sorusuz silinir, dolu sekmede önce sorulur. |
| Renkler | 16 göz yormayan renk ya da en sondaki kutudan istediğin renk. 1.4 öncesinin canlı renkleri yumuşak karşılıklarıyla görünür. |
| Ara | `Ctrl+K` ya da üstteki arama kutusu: tüm sekmelerde arar, sonucun hangi sekmede olduğunu yazar. `Esc` aramayı temizler. |
| Ayarlar | Sol alttaki ayar düğmesi: **Görünüm**, **Davranış**, **Ekip**, **Claude**, **Hakkında**. **Notlara dön** ile çıkılır. |
| Tema | Ayarlar › Görünüm: **Gece** (varsayılan), **Açık**, **Sistem** (Windows'un temasını izler) ya da **Özel**. |
| Özel tema | Ayarlar › Görünüm › **Özel**: arka plan, kenar sütunu, not kartı ve vurgu rengini kendin seç ya da hazır karışımlardan birini al (Grafit, Orman, Okyanus, Mor gece, Kahve, Kum, Nane, Gül). Yazı renkleri okunaklı kalacak şekilde kendiliğinden ayarlanır; seçtiğin renklerde yazılar zor okunacaksa uyarı çıkar. Hızlı not penceresi de bu renkleri kullanır. |
| Yazı tipi | Ayarlar › Görünüm: not ve yapışkan not için ayrı yazı tipi ve boyut (**A− / A+**). Listede hazırların yanında bilgisayarında kurulu bütün yazı tipleri var. Yeni kurduğun yazı tipleri NomadApp yeniden başlayınca listeye girer. |
| Rayı taşı | Rayın üstündeki tutamacı sürükleyip herhangi bir ekranda bırak; kenara yakın bırakırsan yapışır. Ya da Ayarlar › Görünüm › Konum: **Sol / Sağ / Üst** ve **Ekran 1 / 2 / 3** ("Ekran numaralarını göster" hangisinin hangisi olduğunu gösterir). |
| Oyun modu | Sol alttaki oyun kolu düğmesi (ya da Ayarlar › Davranış). Açıkken panel ancak fare rayda 1,5 sn bekleyince açılır, ray bu sürede dolar; o zamana kadar tıklamalar oyuna geçer. |
| Arkada kalabilir | Sol alttaki katman düğmesi (ya da Ayarlar › Davranış, ya da tepsi menüsü). Açıkken NomadApp, yapışkan notlar ve büyük resim pencereleri her zaman üstte durmaz: başka bir pencereye tıklayınca onların arkasında kalır (PureRef'teki "Always on top" kapalıyken olduğu gibi). Panel açılınca, kısayolla (`Ctrl+Alt+Space`) ya da tepsi simgesine tıklayınca bir kez öne gelir. Kapatınca her şey yine en üstte durur. |
| Kod bloğu | **⋯ → Kod bloğu ekle** ya da satıra ```` ``` ```` yazıp `Enter` (dil adı da yazılabilir: ```` ```js ````). Bloğun içinde `Enter` yeni satır, en sonda iki kez `Enter` bloktan çıkar. **Kopyala** düğmesi içeriği panoya alır. Satır içinde `` `komut` `` yazarsan tıklayınca kopyalanır (yazarken `Ctrl`+tık). |
| Linkler | http(s) ile başlayan adresler tıklanabilir, tarayıcıda açılır. Notu yazarken bağlantıyı açmak için `Ctrl`+tık. |
| Pano | Panel başlığındaki sütun düğmesi (ya da sekmenin **⋯** menüsünde **Pano olarak aç**): sekmenin notları ayrı bir pencerede **Yapılacak / Yapılıyor / Bitti** sütunlarında açılır (Trello gibi). Kartlar paneldeki notların aynısıdır: sabitle, kopyala, yapışkan not, tamamlandı, **⋯** menüsü (yazı tipi, not ve yazı rengi, madde, kod bloğu, resim, hatırlatıcı, başka sekmeye taşı, sil), yazarken araç çubuğu, resim şeridi, ekipte kilit. Panele eklenen her özellik panoda da olur. Pencereyi istediğin monitöre taşı, büyüt; açık panolar NomadApp yeniden açılınca aynı yerde gelir. Kartı tutup başka sütuna ya da sıraya sürükle; bırakılan sıra kaydedilir. **Bitti**'ye bırakılan kart tamamlanır (maddeleri işaretlenir), Bitti'den çıkarılınca önceki hâline döner. Son maddesi işaretlenen kart kendiliğinden Bitti'ye geçer. Karta tıklayınca tıkladığın yerde yazarsın; kutuya tıklamak yalnızca işaretler. **Kart ekle** sütunun altında yeni kart açar (`Ctrl+N` Yapılacak'a; boş bırakılan kart silinir). Üstteki sekme adına tıklayıp başka sekmenin panosuna geç. Ekip sekmelerinde de çalışır. Panelde **Yapılıyor** sütunundaki notlar "Yapılıyor" etiketiyle görünür. |
| Acil | Notun üzerindeki bayrak düğmesi ya da **⋯ › Acil olarak işaretle**: not kırmızı şeritli ve **ACİL** etiketli olur, kendi sekmesinde kalır. Sol sütunun en üstündeki **Acil** sayfası bütün sekmelerdeki acil notları tek yerde gösterir (her kartta hangi sekmeden geldiği yazar). Oraya not eklenmez; orada yapılan düzeltme, işaretleme ve tamamlama notun kendisinde yapılır. Ekip notunda acil işareti herkeste görünür. Eskiden açtığın "Acil" adlı bir sekme varsa Acil sayfasındaki **Hepsini işaretle** ile notlarını işaretleyebilirsin. |
| Kişi ve son tarih | Notun **⋯ › Kişi ve son tarih…**: kim yapacak (ekipte ekip listesinden seç ya da ad yaz) ve son tarih (Bugün / Yarın / Cuma / Gelecek hafta ya da istediğin tarih-saat). Notun altında kişinin baş harfleri ve son tarih görünür; son tarihi geçen, tamamlanmamış not kırmızı çerçeveli olur ve "gecikti" yazar. **Son tarihte bana hatırlat** işaretliyse (varsayılan) aynı zamana hatırlatıcı kurulur. Panoda **Bana atananlar** süzgeci yalnızca sana atanan kartları gösterir. |
| @bahsetme | Ekip notunda `@Ali` (ya da tam adı `@Ali Veli`) yaz: yazmayı bitirince (birkaç saniye sonra) Ali'ye Windows bildirimi gider, tıklayınca not açılır. Aynı kişiden aynı notta ikinci kez bahsetmek yeniden bildirim göndermez. Ali o an kapalıysa açınca alır. |
| Ekrana gönder | Ekip notunun **⋯ › Ekip arkadaşının ekranına gönder…**: seçtiğin kişinin ekranında not yapışkan not olarak açılır, bir de bildirim gelir (oyun modundaysa yalnızca bildirim). Kapalıysa açınca gelir. |
| Not geçmişi | Ekip notunun **⋯ › Geçmiş (eski hâller)…**: notun önceki hâlleri, kimin yazdığı ve ne zaman. **Bu hâle döndür** ile eski hâle dön (Geri al da var). Başkasının yazdığının üstüne yazılınca ve en çok 10 dakikada bir eski hâl saklanır; not başına son 30 hâl tutulur. |
| Şablonlar | Yazma kutusunun yanındaki şablon düğmesi (panoda üst çubukta): hazır **Build kontrol listesi**, **Sürüm çıkışı**, **Hata kaydı** ya da kendi şablonların tek tıkla yeni not olur. Kendi şablonun için notun **⋯ › Şablon olarak kaydet**. Ekip şablonları ekipte herkeste. |
| Çöp kutusu | Silinen not (ve silinen sekmenin notları) 30 gün sol sütunun altındaki **Çöp kutusu**'nda durur: hangi sekmeden, ne zaman (ekipte kimin) sildiği ve kaç gün kaldığı yazar. **Geri getir** notu eski sekmesine (sekme yoksa açık sekmeye) koyar. Tek tek **kalıcı sil** ya da **Boşalt**. 30 gün dolunca kendiliğinden silinir. Ekip notlarının çöp kutusu ortaktır: ekipte herkes görür ve geri getirebilir. Claude'un sildiği notlar da buraya gelir. |
| Etiket | Notun herhangi bir yerine `#bug`, `#arayüz` gibi yaz: renkli etiket olur (her etiketin rengi sabit, ekipte herkeste aynı). Harfle başlamalı (`#12` etiket değil); büyük/küçük harf fark etmez. Panelde etikete tıklayınca o etiketi arar; panoda tıklayınca o etiketli kartları süzer. |
| Panoda arama ve süzgeç | Panonun üstündeki **Kartlarda ara** kutusu (`Ctrl+F`): yazdıkça yalnızca eşleşen kartlar kalır. Altındaki **Etiketler** çubuğundan bir ya da birkaç etiket seç: seçilenlerden herhangi birini taşıyan kartlar görünür, sütun sayıları "görünen/toplam" olur. **Süzgeci temizle** ya da `Esc` hepsini geri getirir. Süzgeç açıkken de kart sürüklenebilir. |
| Hatırlatıcı | Notun **⋯ › Hatırlatıcı kur…** menüsü ya da panodaki kartın zil düğmesi: **1 saat sonra**, **Bu akşam 20:00**, **Yarın 09:00**, **Pazartesi 09:00** ya da istediğin tarih ve saat. Notun altında zil ve zaman görünür. Vakti gelince Windows bildirimi çıkar (panelde de yazar); bildirime tıklayınca panel açılıp not gösterilir. Hatırlatıcı bir kez çalar. NomadApp kapalıyken vakti gelenler açılışta çalar. Ekip notundaki hatırlatıcı yalnızca senin bilgisayarında durur, ekibe gitmez. |
| Yapışkan not | Notun üzerindeki yapışkan not düğmesi: not her zaman üstte duran küçük bir pencerede açılır, panelle anlık eşitlenir. Konumu hatırlanır. Kapatmak notu silmez. |
| Hızlı not | `Ctrl+Alt+N` (`Tab`: sekme değiştir, `Enter`: kaydet, `Esc`: kapat) |
| Resim | Resmi panele, bir nota ya da sol sütundaki bir sekmeye sürükle, ya da `Ctrl+V`. Yazma kutusundaki resim düğmesi panodaki resmi yeni not yapar. |
| Küçük resim boyutu | Notun resim başlığındaki **− / +** (satırda 5 / 3 / 2 / 1 resim). |
| Büyük görme | Resme tıkla: ayrı pencerede açılır. Tekerlek ya da − / + ile büyüt-küçült, sürükleyerek kaydır, çift tık ya da `0` ile sığdır, `%` yazısına tıkla ya da `1` ile gerçek boyut. |
| Resmi kaldır | Resme sağ tıkla (Geri al ile geri gelir). |
| Kapat | **⋯ → NomadApp’ı kapat** ya da Ayarlar › Hakkında. Notlar kayıtlı kalır. |

## Ekip notları (ekiple ortak)

Sol üstteki **Kişisel | Ekip** düğmesi kişisel notlarla ekip notları arasında geçiş yapar. Raydaki kişi simgesi de aynı işi görür: tek kişi kişisel, iki kişi ekip notlarının gösterildiğini söyler; tıklayınca diğerine geçer. Ekip sayfasında ray ve yazma kutusu yeşil-mavi olur, başlıkta **EKİP** yazar. **Ekip** düğmesinin yanındaki nokta bağlantıyı gösterir: yeşil bağlı, sarı bekliyor.

- Ekip notları ekibin ortak Firebase projesinde durur. Biri yazdığında not birkaç saniye içinde herkeste görünür.
- Sol altta **ÇEVRİMİÇİ** listesinde o an NomadApp'ı açık olan ekip arkadaşların görünür (ekip koduyla kullanımda).
- Biri bir notu düzenlerken not başkalarına kilitlenir ve üzerinde "Ahmet düzenliyor…" yazar.
- Her notun altında son değiştirenin adı görünür.
- Ekip notlarına da resim eklenir: düzenlerken `Ctrl+V`, sürükle-bırak ya da **⋯ › Panodaki resmi ekle**. Resim gönderilmeden önce küçültülür (en uzun kenar 2560 px, büyük olanlar JPEG) ve ekibin Firebase'inde panodan ayrı bir yerde durur; her arkadaşın bilgisayarına bir kez iner. İnternet yokken eklenen resim bağlantı gelince gönderilir. Tek resim en fazla 4 MB.
- Ekip notu da yapışkan not olarak ekrana alınabilir. Yapışkanda yazmaya başlayınca not kilitlenir; başkası düzenliyorsa yapışkanda "Ahmet düzenliyor…" yazar ve yazılamaz.
- İnternet yokken yazılanlar bekler ve bağlantı gelince gönderilir.
- Kişisel notlar Firebase'e hiç gitmez.
- Hesap gerekmez: ekibi kuran kişi Firebase kodunu yapıştırır, NomadApp gizli bir ekip kodu (`SN2:…`) üretir. Bu kodu yapıştırıp adını yazan ekibe katılır. Kodu yalnızca ekibinle paylaş.
- Ekibe katılım için Ayarlar › **Ekip** › **Davet mesajını kopyala**: indirme bağlantısı, 3 adım ve ekip kodu tek mesajda.
- Kurulum için `firebase/FIREBASE_KURULUM.md` dosyasına bak. Bu kurulumu yalnızca ekibi kuran kişi bir kez yapar.

## İkon sayfası (ikon sanatçısıyla çalışma)

Sol üstteki üçüncü düğme **İkon**. Oyunun ikonları ekipte ortak bir listede durur; ikon sanatçısı da NomadApp'ı kurup aynı ekip koduyla katılır.

- **Liste (2.3):** ikonlar durumlarına göre bölümlerde: önce **Başlanmadı**, **Referans iletildi**, **Başlandı**, **Çizildi**; **Boyandı** ve **Oyunda** altta katlı (başlığa tıkla: aç / katla, seçim hatırlanır). Katlı bölümde yalnızca yeni olanlar görünür, başlıkta “N yeni” yazar (sanatçının yeni boyadığı ikon gözden kaçmaz). Her ikon bir kutucuk: önizleme, Türkçe ad, altında İngilizcesi. Kutucukta yalnızca **YENİ**, okunmamış sayısı ve son 24 saatte değiştiyse zamanı durur; durum, asset adı, grup, dosya ve mesaj sayısı üzerine gelince görünür. Her durumun kendi rengi var (gri, mavi, turuncu, sarı, mor, yeşil). Üstte arama, durum süzgeçleri (yalnız içinde ikon olanlar; arama ya da süzgeç açıkken bütün bölümler açık) ve ilerleme çubuğu. Sol sütunda gruplar (Interactables, NPC…).
- **Revize geldi (2.5):** bitmiş ya da yolda bir ikon için revize gelince işaretle: ikon sayfasında adımların altındaki **Revize geldi** düğmesi (ya da kutucuğu sürüklerken üstteki şeritte **Revize**). İkon listede en üstteki pembe **Revize geldi** bölümüne geçer (adımları korunur); üstte **Revize** süzgeci ve ilerleme satırında “N revize” çıkar. Karşı tarafa Windows bildirimi gider (“Faruk revize istedi”), zilde ve bildirimlerde görünür. İşaretleyince mesaj kutusu açılır: ne değişeceğini **Yazışma**'ya yaz. İkon sayfasında kimin ne zaman istediği yazar; revize bitince **Revize bitti**'ye bas (ya da kutucuğu eski bölümüne sürükle), ikon önceki durumuna döner.
- **Durum değiştirme:** kutucuğu tutup başka bir durum bölümüne bırak; sürüklerken üstte bütün durumlar (boş olanlar da) çıkar, oraya da bırakılabilir. İkon o duruma geçer: o adım işaretlenir, sonraki adımlar kalkar, öncekilere dokunulmaz. Kimin değiştirdiği kaydedilir; birkaç saniye **Geri al** ile eski hâli (eski kişi ve zamanıyla) döner.
- **İkon sayfası:** kutucuğa tıkla (ya da seçip Enter). Durum adımları (**Referans iletildi › Başlandı › Çizildi › Boyandı › Oyuna eklendi**; sanatçı çizime başlayınca **Başlandı**'yı işaretler), altında **Revize geldi**, görseller (mevcut ikon, oyundan görüntü ve eklenen görseller; Ctrl+V ile yapıştırılabilir), tasarım açıklaması ve not, **Final dosyalar**, **Yazışma** ve bilgiler (satır adı, asset yolu, Drive linki).
- **Görseller (2.6):** mevcut ikon, oyundan görüntü ve eklenen her görsel üstte aynı büyük kutularda durur (eskiden küçük “Referans görseller” şeridi). Yeni görsel eklemenin üç yolu: başlıktaki **Görsel ekle** (birden çok dosya seçilebilir), resmi panele sürükle-bırak ya da **Ctrl+V** ile panodan yapıştır. Ctrl+V ikon sayfasının her yerinde çalışır; boş **Mevcut ikon** ya da **Oyundan görüntü** kutusunun üstündeyken o kutuya girer, **Yazışma** kutusundayken mesaja eklenir, bir yazı alanındayken panoda yazı da varsa normal yapıştırma olur. Dolu bir kutunun üstüne resim bırakınca o resim değişir. Kaldırma ve değiştirme **Geri al** ile geri alınabilir. Eklenen görselin üstündeki ada (Referans 1…) tıklayınca, final dosyanın yanındaki kaleme basınca adı değişir (3.4.12; dosya uzantısı aynı kalır, İkonlarım'da Drive'daki final dosyanın adı da değişir). Resimler kutuya her zaman tam sığar; tıklayınca büyük hali açılır. Kutuların altındaki tutamağı aşağı çekince bütün görseller büyür, yukarı itince küçülür (klavyede ↑ ↓); çift tık varsayılan boya döndürür, boy bu bilgisayarda hatırlanır. Uygulamada ve büyük pencerede sayfa iki ayrı sütundur: solda görseller, final dosyalar ve bilgiler; sağda tasarım ve yazışma.
- **Final dosyalar:** sanatçı **Yükle**'ye basar ya da dosyayı kutuya sürükler. Her yükleme yeni sürüm olur (v1, v2…), en sonuncusu **SON** etiketiyle üstte. Resim dosyalarının önizlemesi listede de görünür. Tek dosya en fazla 10 MB; daha büyükleri Drive'a konup linki **Drive linki** alanına yazılır.
- **Çöp kutusu (2.9):** ikon sayfasının sağ üstündeki çöp kutusu düğmesi ikonu çöp kutusuna taşır (bildirimdeki **Geri al** hemen geri getirir ve açar). Silinen ikonlar İkonlar › **Çöp kutusu**'nda 30 gün durur; ekipte herkes görür, **Geri getir** ile yazışması ve dosyalarıyla geri getirebilir ya da kalıcı silebilir (**Boşalt** hepsini). 30 gün dolunca yazışması ve dosyalarıyla tamamen silinir. Silinmiş bir ikona yazılmaz (geç kalan mesaj ya da düzenleme ikonu geri getirmez). Eski sürümü kullananlar silerse ikon çöpe gitmez, doğrudan silinir; herkes güncellemeli.
- **Dosya silme (2.7):** yanlış yüklenen sürüm, satırındaki çöp kutusu düğmesiyle silinir (ekipten herkes silebilir). Kayıt herkesten hemen kalkar; bildirimdeki **Geri al** aynı sürümü, aynı yükleyen ve zamanla geri getirir. Yaklaşık 20 saniye sonra dosyanın kendisi ekip deposundan silinir (uygulama bu arada kapanırsa sonraki açılışta). Kayıt klasöründeki kopyası değişmemişse her bilgisayarda Geri Dönüşüm Kutusu'na gider (Google Drive klasörüyse Drive çöpüne de düşer); elle değiştirilmiş kopyaya dokunulmaz. En son sürüm silinip yeniden yüklenirse aynı numarayı alır (v2 silinince yeni yükleme yine v2).
- **Yazışma:** mesaj yaz, resim yapıştır ya da ekle. Yanlış gönderdiğin mesajın üzerine gelince sağ üstte çöp kutusu çıkar: tıklayınca mesaj herkesten silinir, birkaç saniye **Geri al** ile geri getirilebilir. Yalnızca kendi mesajlarını silebilirsin. Karşı tarafa gitmiş Windows bildirimi geri alınamaz, ama mesaj listeden, zilden ve **YENİ** etiketinden kalkar.
- **Kayıt klasörü:** **⋯ › Klasör seç…** Yüklenen final dosyalar o klasöre `Grup\SatırAdı_v2.png` adıyla kendiliğinden kaydedilir (hemen ve 5 dakikada bir). Google Drive masaüstü uygulamasının klasörünü seçersen dosyalar Drive'a da gider; Google girişi gerekmez. Klasördeki dosyaları silersen yeniden yazılmaz.
- **Bildirimler:** başkası bir ikonu başlatınca, çizince, boyayınca (her adım), dosya yükleyince ya da mesaj yazınca:
  - Windows bildirimi gelir; tıklayınca o ikon açılır (çok sayıda varsa tek özet bildirim).
  - İkon listenin üstündeki **zil** ve sol sütundaki **Bildirimler** satırı yeni olanları sayar. Açınca kim, hangi ikonda, ne yaptı listelenir; tıklayınca ikon açılır. **Hepsini okundu say** ile temizlenir.
  - Listede o ikonun kutucuğunda kırmızı **YENİ** etiketi (üzerine gelince hangi adım olduğu) ve kırmızı çerçeve çıkar. İkonu açınca kalkar.
  - Panel kapalıyken raydaki kişi düğmesinde kırmızı nokta görünür; tıklayınca bildirimler açılır.
  - İçe aktarılan durumlar bildirim üretmez.
- **İçe aktarma:** **⋯ › Sheet listesini içe aktar…** ile hazırlanmış `.sidenote.json` dosyası yüklenir (satırlar, durumlar, küçültülmüş resimler). Aynı satır ikinci kez eklenmez. Bu dosya oyun görselleri içerdiği için depoya konmaz.
- **Büyük pencere:** listenin üstündeki pano düğmesi İkon sayfasını ayrı, geniş bir pencerede açar.

## İkonlarım (kişisel, Google Drive'da) (3.1)

İkon sayfasının kişisel olanı: **Kişisel** panosunun altında **İkonlarım**. Adımlar, görseller, final dosyalar, sürümler ve çöp kutusu ekiptekiyle aynı; sayfada yalnızca ad ve grup sorulur (tasarım, not ve asset alanları 3.4.11'de kaldırıldı; eskiden doldurulmuş alanlar o ikonda görünmeye devam eder).

- Veriler kullanıcının kendi Google Drive'ında: final dosyalar ve görseller Drive'da görünen **NomadApp › İkonlar** klasörüne, ikon listesi Drive'ın uygulamaya ayrılmış gizli bölümüne kaydedilir. Aynı Google hesabıyla bağlanan her bilgisayarda ve telefonda (3.2) aynı liste görünür.
- Başlamak için **İkonlarım** › **Google ile bağlan**: tarayıcıda Google izin sayfası açılır, izin verince uygulamaya döner. NomadApp yalnızca kendi oluşturduğu dosyaları görebilir; Drive'ın geri kalanına erişemez.
- İnternet yokken de çalışır; değişiklikler bağlantı gelince Drive'a gider. Her cihaz Drive'da yalnız kendi dosyasını yazar, okurken hepsi birleştirilir: iki cihaz aynı anda yazsa da veri kaybolmaz.
- Listenin üstündeki kişi düğmesi: bağlı hesap, eşitleme durumu, **Şimdi eşitle**, **Drive'da aç**, **Google bağlantısını kes** (ikonlar Drive'da kalır, tekrar bağlanınca geri gelir).
- Dosya sınırı 200 MB. Silinen final dosya "Geri al" süresi geçince Drive çöpüne gider (oradan da geri alınabilir).

### Google ayarı (bir kez, uygulama sahibi)

1. console.cloud.google.com'da proje aç (örn. NomadApp), **Google Drive API**'yi etkinleştir.
2. **Google Auth Platform**: uygulama adı NomadApp, kitle **External**; **Data Access**'e `drive.file` ve `drive.appdata` izinlerini ekle; **Audience** › **Publish app** (test modunda Google girişi 7 günde bir düşer).
3. **Clients** › **Desktop app** istemcisi oluştur; Client ID ve Client secret'ı GitHub'da depo › Settings › Secrets and variables › Actions'a `GOOGLE_CLIENT_ID` ve `GOOGLE_CLIENT_SECRET` olarak ekle. Bunlar depoya girmez; yalnız kurulum dosyasına yazılır. Eklenmezse İkonlarım "Google bağlantısı bu sürümde ayarlı değil" der.
4. Telefon için: **Clients** › **Android** istemcisi: paket `com.nomadrealms.nomadapp`, imza anahtarının SHA-1'i. Telefonda gizli anahtar gerekmez; Google uygulamayı paket adı ve imzasından tanır.

## Bildirimler (2.8)

**Ayarlar › Bildirimler**'de ekip ve ikon bildirimleri ayrı ayrı açılıp kapanır:

- **Ekip bildirimleri:** **@bahsetmeler** (biri bir kartta senden bahsedince) ve **Sana gönderilen notlar** (biri bir notu ekranına gönderince; kapalıyken not ekranda açılmaz).
- **İkon bildirimleri:** **Adımlar** (Referans iletildi, Başlandı, Çizildi, Boyandı, Oyuna eklendi), **Revize istekleri**, **Yazışma mesajları**, **Yeni final dosyalar**. Kapalıyken de hepsi İkonlar › Bildirimler'de görünür; yeniden açınca kapalıyken olanlar birden gelmez.
- **Sustur:** **1 saat** ya da **Sabaha kadar** (09:00) ekip ve ikon bildirimi gelmez; **Şimdi aç** erken bitirir. Kenar çubuğu görünümünde **Oyun modunda sustur** da var.
- **Sessiz bildirim:** bildirimler ses çıkarmadan gelir.
- Hatırlatıcılar her zaman gelir; susturmak onları etkilemez.
- Tepsideki simgeye sağ tıklayıp **Bildirimler**'den de Ekip / İkon bildirimlerini açıp kapatabilir, susturabilir ya da ayarları açabilirsin.

## Android (telefon)

Google Play yok; uygulama doğrudan APK dosyasıyla kurulur ve yalnızca ekip içinde kullanılır.

- **Telefonda olanlar:** ekip notları (sütunlar, kartlar, maddeler, durum, acil, kime atandığı, son tarih, resimler, çöp kutusu) ve İkonlar (adımlar, görseller, final dosyalar, yazışma, bildirimler, çöp kutusu).
- **Kişisel › İkonlarım (3.2):** menüde Kişisel › İkonlarım › **Google ile bağlan**; telefonun kendi Google izin penceresi açılır. Bilgisayarda bağladığın hesabı seçince aynı ikon listesi, notlar ve dosyalar telefonda da görünür. Telefondan yüklenen dosya sınırı 50 MB. Bağlantı Ayarlar › Google hesabı'ndan kesilir.
- **Kişisel notlar (3.3):** bilgisayarda Google bağlıysa Kişisel panodaki sütunlar ve kartlar Drive'a da eşitlenir; telefonda menüde **Kişisel** altında sütunlar olarak görünür, düzenlenir, yeni kart eklenir. Bilgisayardaki `notes.json`, günlük yedekler ve Claude bağlantısı aynen çalışır. İlk eşitlemede iki tarafın birleşimi alınır (hiçbir not silinmez) ve önce `backups/notes-drive-oncesi-….json` adıyla tam yedek alınır. Hatırlatıcılar yalnızca o bilgisayarda kalır.
- **Tek dokunuşla güncelleme (3.3):** yeni sürüm çıkınca üstteki çubukta **Güncelle**'ye bas; APK uygulamanın içinde iner ve Android'in kurulum penceresi açılır, yalnızca **Kur**'a basılır. İlk seferde telefon “bu kaynaktan kuruluma izin ver” diye sorar.
- **Kurulum:** telefonda APK bağlantısını aç, dosyayı indir ve aç. Telefon “bilinmeyen uygulamalar” için izin isterse tarayıcıya izin ver. Sonra bilgisayardaki NomadApp'te Ayarlar › Ekip › **Yalnızca kodu kopyala** ile alınan kodu telefona gönder ve uygulamaya yapıştır.
- **Güncelleme:** yeni sürüm çıkınca uygulamanın üstünde “NomadApp x.y.z hazır · İndir” çıkar; indirip açınca üstüne kurulur, veriler kalır. Ayarlar › Sürüm › **Güncellemeleri denetle** ile elle de bakılabilir.
- **Bildirimler:** @bahsetmeler, sana gönderilen notlar ve ikon olayları (adım, revize, yazışma, yeni dosya). Uygulama açıkken ya da arka planda çalışırken gelir; telefon uygulamayı tamamen kapatınca gelmez (sunucu yok, ücretsiz plan yeterli). Ayarlar'dan ekip ve ikon bildirimleri ayrı ayrı kapatılabilir.
- **Final dosyalar:** resimler uygulamada açılır; PSD gibi diğer dosyalar **Aç** ile telefonun paylaş menüsünden başka bir uygulamaya ya da Dosyalar'a gönderilir.
- **Aynı kişi, iki cihaz (3.0.1):** telefonda bilgisayardakiyle aynı adı kullan. Aynı ad aynı hesap sayılır: ekip listesinde ve çevrimiçi listesinde bir kez görünürsün, @bahsetmeler ve ekrana gönderilen notlar iki cihaza da gelir, kendi telefonundan yaptığın şey bilgisayarda bildirim ya da “YENİ” işareti çıkarmaz, telefondan yazdığın ikon mesajı bilgisayarda da senin mesajın sayılır (silebilirsin). Bir kart öbür cihazında açıksa “Diğer cihazın düzenliyor” yazar. Telefonda ilk bağlanırken ekipteki adlar listelenir; ad sonradan Ayarlar › Adın'dan değişir.

### İmza anahtarı (bir kez)

Telefonların güncellemeyi eski sürümün üstüne kurabilmesi için her APK aynı anahtarla imzalanır. Anahtar depoda **durmaz**; GitHub'ın gizli ayarlarında durur:

1. GitHub'da depo › **Settings** › **Secrets and variables** › **Actions** › **New repository secret**.
2. `ANDROID_KEYSTORE_B64` ve `ANDROID_KEYSTORE_PASSWORD` adlarıyla iki gizli değer ekle (değerler, anahtarla birlikte verilen metin dosyasında).
3. Anahtar dosyasının (`.jks`) bir yedeğini depo dışında sakla. Kaybolursa yeni anahtarla çıkan sürüm eskisinin üstüne kurulmaz; herkesin uygulamayı silip yeniden kurması gerekir.

Anahtar eklenmeden gönderilen sürümde Windows kurulumu yine yayınlanır; yalnızca Android işi “imza anahtarı eklenmemiş” hatasıyla durur. Anahtarı ekleyince Actions › **Sürüm yayınla** › **Run workflow** ile APK eklenir.

## Claude ile kullanım (MCP)

Claude notlarını okuyup düzenleyebilir: "Unreal sekmesine şu maddeleri ekle", "shader maddesini bitti işaretle", "notlarımda LOD geçenleri bul" gibi. Panoyu da bilir: "Yapılıyor'da ne var?", "kuyruk kartını Bitti'ye al", "#bug etiketli kartları listele", "yarın 10'da bana bu notu hatırlat" diyebilirsin.

1. Ayarlar › **Claude** › **Claude notlarıma erişebilsin** anahtarını aç. Uygulama, Claude masaüstü ayarına `kenar-notlari` girdisini kendisi yazar (diğer girdilere dokunmaz, önce `claude_desktop_config.kenar-yedek.json` yedeğini alır).
2. Claude uygulamasını tamamen kapat (saatin yanındaki tepsi simgesinden de) ve yeniden aç. Bu sadece ilk açışta ya da uygulamanın yeri değişince gerekir.

- Anahtar kapalıyken Claude notlara hiçbir şekilde erişemez (ne okuyabilir ne yazabilir). Kapatmak anında etkilidir.
- Bağlantı uygulamanın kendi exe'si ile çalışır: Node.js ya da proje klasörü gerekmez.
- NomadApp açıksa değişiklikler panelde anında görünür. Kapalıysa dosyaya yazılır, uygulama açılınca görünür.
- Yerel bağlantı sadece bu bilgisayardan (127.0.0.1) ve her açılışta değişen bir anahtarla çalışır.
- Araçlar: list_tabs, list_notes (sütuna / etikete göre süzülebilir), get_note, search_notes, add_note, update_note, set_task, set_column (panoda Yapılacak / Yapılıyor / Bitti), set_reminder (hatırlatıcı), move_note, delete_note, add_tab, update_tab, open_sticky. Yanıtlarda her notun sütunu, etiketleri ve hatırlatıcısı da var.
- Claude bağlantısı yalnızca kişisel notlarda çalışır (ekip notlarında değil).
- `Claude_Baglantisini_Kur.bat` eski yöntemdir (Node.js ile proje klasöründen çalıştırır); artık gerek yok.

## Veriler

Ad NomadApp olsa da veri klasörü eski adla kalıyor, böylece notlar taşınmadan aynen kullanılıyor.


- Notlar: `%APPDATA%\KenarNotlari\notes.json`
- Eklenen resimler: `%APPDATA%\KenarNotlari\images`
- Açık resim pencereleri ve konumları uygulama yeniden açıldığında geri gelir
- Her gün otomatik yedek alınır ve son 7 yedek saklanır: `backups\notes-YYYY-MM-DD.json`
- İkon dosyalarının bu bilgisayardaki kopyası: `%APPDATA%\KenarNotlari\icon-files`
- Ekip notlarındaki adın ve oturum: `%APPDATA%\KenarNotlari\company-auth.json` (Windows'un kendi şifrelemesiyle saklanır). Ekip notlarının çevrimdışı kopyası: `company-cache.json`
- Ayarlar › Hakkında › **Değiştir…** ile notları OneDrive veya Dropbox klasörüne taşıyabilirsin. Aynı dosyayı iki bilgisayarda **aynı anda** açık tutma.

## Dosyalar

- `src/main.js`: pencere, ekran yerleşimi, sürükleme, tepsi, kısayollar, kayıt
- `src/dock.html / dock.js / style.css`: ray ve panel arayüzü (tasarım: Odak)
- `src/quick.html / quick.js`: hızlı not penceresi
- `src/ref.html / ref.js`: resim görüntüleme penceresi
- `src/sticky.html / sticky.js`: yapışkan not penceresi
- `src/app.css`: uygulama penceresi (sol menü, her sekmenin bir sütun olduğu pano); kodu `dock.js` içinde (`?app=1`)
- `src/iconview.js / iconview.css`: İkon sayfası (liste, ikon sayfası, dosyalar, yazışma)
- `src/board.css`: pano kipi (pano penceresi panelin kendisidir: `dock.html?board=1`, kartlar üç sütunda)
- `src/theme.css`: tema renkleri (panel ve pano ortak)
- `src/editor.js / note.css`: not düzenleyici (göründüğü gibi düzenleme, onay kutuları, kod blokları, linkler, geri al) — panel ve yapışkan not ortak
- `src/render.js`: yazı tipi, renk, tema ve görev sayımı yardımcıları
- `src/icons.js`: arayüz ikonları
- `src/ops.js`: not işlemleri (uygulama ve Claude bağlantısı ortak kullanır)
- `mcp/server.js`: Claude için MCP sunucusu · `mcp/install.js`: Claude ayarına ekleyen betik
- `src/preload.js`: arayüz ile ana süreç arasındaki köprü
- `src/company.js`: ekip notları senkronu (Firebase Realtime Database, canlı akış, kilit, kim çevrimiçi, çevrimdışı kuyruk)
- `src/google.js`: Google hesabı bağlantısı (tarayıcıda izin, yerel adrese dönüş, PKCE, jeton yenileme)
- `src/drive.js`: Google Drive istemcisi ve İkonlarım'ın Drive'daki deposu (cihaz başına dosya, birleştirme, çevrimdışı çalışma)
- `src/picons.js`: İkonlarım'ın ana süreç tarafı (Google bağlantısı, dosyalar, görseller, arayüz kanalları)
- `firebase/database.rules.json`: Firebase güvenlik kuralları · `firebase/FIREBASE_KURULUM.md`: kurulum rehberi
- `.github/workflows/release.yml`: GitHub'da kurulum dosyasını ve Android APK'sını oluşturup sürümü yayınlayan otomatik iş
- `mobile/web/`: Android uygulamasının arayüzü (`index.html`, `mobile.js`, `mobile.css`). Ekip eşitlemesi (`src/company.js`) ve İkon sayfası (`src/iconview.js`) bilgisayardakiyle aynı dosyalardır
- `mobile/build-web.js`: telefon arayüzünü `mobile/www` klasörüne toplar · `mobile/patch-android.js`: Android projesini ayarlar (sürüm, simgeler, imza, Google girişi) · `mobile/native/NomadGooglePlugin.java`: telefonda Google girişi (Google Play hizmetleri)
- `mobile/capacitor.config.json`, `mobile/package.json`: Android paketi (Capacitor) ayarları · `mobile/res/`: uygulama ve bildirim simgeleri
