# Ezan Vakti

Sistem tepsisinde (Windows) / menü çubuğunda (macOS) duran, yaklaşan ezan vaktine kalan süreyi gösteren küçük uygulama. Vakitler Diyanet İşleri Başkanlığı verisidir.

## Çalıştırma

Node.js 20+ gerekir.

```
npm install
npm start
```

İlk açılışta il/ilçe seçme penceresi gelir. Sonrasında uygulama yalnızca tepside çalışır.

## Neler yapar

- **macOS:** menü çubuğunda `İkindi 1:23` gibi canlı geri sayım.
- **Windows / Linux:** simgenin üzerine gelince ipucu (`İkindi'ye 1 sa 23 dk kaldı (15:22)`), tıklayınca menü.
- Menüde günün 6 vakti (sıradaki işaretli), miladi ve hicri tarih.
- Ayarlar: vakit girince bildirim, 5/10/15/30 dk önce hatırlatma, Güneş'i say/sayma, bilgisayar açılınca başlat (paketli sürümde).
- Vakitler 30 günlük çekilip diske kaydedilir; internet yokken de çalışır, 6 saatte bir yenilenir.

## Veri kaynağı

`https://ezanvakti.emushaf.net` — Diyanet verisini anahtarsız sunan ücretsiz API (`/sehirler/2`, `/ilceler/{il}`, `/vakitler/{ilçe}`). Adresi `lib/api.js` içinde ya da `EZAN_API_BASE` ortam değişkeniyle değiştirebilirsiniz.

Diyanet'in kendi resmi servisi (`awqatsalah.diyanet.gov.tr`) kullanıcı adı/şifre gerektirir; istenirse `lib/api.js` o servise uyarlanabilir.

## Paketleme

```
npm run dist
```

`electron-builder` ile Windows (NSIS), macOS (dmg) ve Linux (AppImage) çıktısı verir. Her platformun paketi kendi işletim sisteminde derlenmelidir.

## Test

```
npm test                       # vakit hesapları
node test/fixture-server.js    # sahte API; EZAN_API_BASE=http://127.0.0.1:8787 npm start
```
