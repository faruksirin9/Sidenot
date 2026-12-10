# Ekip notları için Firebase kurulumu

Ekip notları, ekibin ortak kullandığı ücretsiz bir Firebase veritabanında durur. Kurulumu yalnızca ekibi kuran kişi bir kez yapar. Diğer ekip üyeleri yalnızca bir kod yapıştırıp adını yazar; hesap açmak gerekmez.

Ücretsiz plan (Spark) kredi kartı istemez. Aynı anda en fazla 100 bağlantıya izin verir; küçük bir ekip için yeterlidir.

## 1. Proje oluştur

1. https://console.firebase.google.com adresine Google hesabınla gir.
2. **Proje oluştur** (Create a project) seçeneğine bas ve bir ad ver. Google Analytics ve Gemini sorularını kapatabilirsin.

## 2. Veritabanını oluştur ve kuralları yapıştır

1. Sol menüden **Databases & Storage → Realtime Database** sayfasına gir ve **Create Database** düğmesine bas.
2. Bir konum seç (Belgium ya da United States, ikisi de olur) ve **Start in locked mode** ile oluştur.
3. **Rules** sekmesine geç ve oradaki metnin hepsini sil.
4. Bu klasördeki `database.rules.json` dosyasının içeriğini olduğu gibi yapıştır ve **Publish** düğmesine bas.

## 3. Bağlantı kodunu al

1. **Project Overview** sayfasında **+ Add app** düğmesine bas ve web simgesini (`</>`) seç.
2. Bir takma ad yaz (örnek: `sidenote`). Firebase Hosting'i işaretleme ve **Register app** de.
3. `const firebaseConfig = { … }` ile başlayan kodun hepsini kopyala.

> İçinde `databaseURL` satırı yoksa, Realtime Database sayfasındaki `https://…firebasedatabase.app` ya da `https://…firebaseio.com` adresini de kopyala ve kodun altına ekle.

## 4. Sidenote'ta ekibi kur

1. Fareyi ekran kenarındaki ince Sidenote rayına getir; panel açılınca sol üstteki **Ekip** düğmesine bas.
2. Kopyaladığın kodu kutuya yapıştır, adını yaz ve **Bağlan** düğmesine bas.
3. Sidenote senin için gizli bir **ekip kodu** üretir. Bu kod `SN2:` ile başlar.

## 5. Ekip arkadaşlarını ekle

1. **Davet mesajını kopyala** düğmesine bas ve mesajı arkadaşlarına gönder; içinde indirme bağlantısı, kurulum adımları ve ekip kodu var. Bu düğme boş panoda, kurulumdan hemen sonra çıkan bildirimde ve Ayarlar › **Ekip** bölümünde var.
2. Arkadaşların Sidenote'ta **Ekip** düğmesine basıp kodu yapıştırır, adlarını yazar ve **Bağlan** der. Hepsi bu kadar.

## Güvenlik: ekip kodu bir anahtardır

- Ekip kodunu bilen herkes ekip notlarını okuyup değiştirebilir. Kodu yalnızca ekibinle, özel mesajla paylaş; herkese açık kanallara yazma.
- Kod tahmin edilemez (24 karakterlik rastgele anahtar). Kodu bilmeyen biri, veritabanındaki başka ekipleri listeleyemez.
- Notların altındaki isimler doğrulanmaz; herkes adını kendisi yazar.
- Biri ekipten ayrılırsa ya da kod yanlış yere giderse: Ayarlar › Ekip › **Bağlantıyı kaldır** de, Firebase kodunu yeniden yapıştırıp yeni bir ekip kur ve yeni kodu yalnızca kalanlara gönder. Eski ekibin notları Firebase'de durur; gerekirse Realtime Database → Data sekmesinden `teams` altındaki eski ekibi silebilirsin.

## Nasıl çalışır?

- Biri bir ekip notu yazdığında, not birkaç saniye içinde herkesin ekranında görünür.
- Biri bir notu düzenlerken not başkaları için kilitlenir ve üzerinde "Ahmet düzenliyor" yazar. Düzenleme bitince kilit kalkar. Uygulama kapanırsa kilit 75 saniye sonra kendiliğinden düşer.
- Her notun altında son değiştiren kişinin adı ve zaman görünür.
- İnternet giderse yazdıkların bilgisayarında bekler ve bağlantı gelince gönderilir. Her bilgisayar ekip notlarının bir kopyasını da saklar.
- Kişisel notlar hiçbir zaman Firebase'e gitmez; yalnızca senin bilgisayarında kalır.
- Şimdilik ekip notlarına resim eklenemez ve ekip notları yapışkan not olarak ekrana alınamaz. Claude bağlantısı da yalnızca kişisel notları görür.

## Sorun giderme

| Mesaj | Ne yapmalı |
|---|---|
| "Ekibe ulaşılamadı … kuralları yapıştırıp Publish dediğinden emin ol" | 2. adımdaki kuralları güncel `database.rules.json` ile tekrar yapıştır ve **Publish** de. Sonra **Tekrar dene** düğmesine bas. |
| "Bu ekip kodu bozuk ya da eksik kopyalanmış" | Kodu `SN2:` dahil baştan sona tekrar kopyala. |
| "Kodda veritabanı adresi (databaseURL) yok" | 3. adımdaki nota bak. |
| Ekipten çıktın | Bina simgesine geç, adını yaz ve **Katıl** de. |

## Hesaplı kullanım (isteğe bağlı)

Daha önce e-posta/şifreyle bağlandıysan giriş ekranındaki **Hesapsız kullan (ekip koduyla)** düğmesi aynı veritabanında yeni bir ekip kodu oluşturur. Hesaplı kullanım (`SN1:` kodları) eski kurulumlar için çalışmaya devam eder. Bu kullanım şekli Firebase'de **Security → Authentication → Sign-in method → Email/Password** seçeneğinin açılmasını gerektirir.
