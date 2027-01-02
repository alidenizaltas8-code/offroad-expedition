# Offroad Expedition

Three.js ile yapılmış, tarayıcıda çalışan 3D offroad oyunu. Harici varlık dosyası yoktur; arazi, araçlar, garaj, galeri ve sesler çalışma anında üretilir.

## Özellikler

- **Yarış modu:** START çizgisinden FINISH çizgisine uzanan toprak yol, kronometre, yol ilerleme yüzdesi ve en iyi süre kaydı
- **Freestyle modu:** kutu taşıma ve keşif görevleri
- **Dört araç:** çevik **Buggy** (ücretsiz), ağır **240 Wagon** ("İsveç Kutusu", 300 coin), yük taşımada güçlü **Kamyonet** (700 coin) ve dengeli **JEEP** (1000 coin)
- **Coin sistemi:** haritadaki altın coinleri topla (her biri +5), yarışı bitirince +100 ve Freestyle görevi tamamlayınca +35 coin kazan; bakiye `localStorage`'da saklanır
- **Garaj:** kapıya dokununca açılan araç seçim ve geliştirme ekranı; sahip olduğun araçlar arasında geçiş yap, seçim `localStorage`'da saklanır
- **Galeri:** haritadaki vitrin binasına yaklaşınca açılan araç satın alma ekranı; kilitli araçları coinle satın al, sahiplik `localStorage`'da saklanır (satın alınan araç otomatik seçilmez)
- **Araç geliştirme:** garajda her araç için coin harcayarak **Motor** (hız ve ivmelenme), **Yol Tutuşu** (viraj ve çamur tutuşu) ve **Fren** (fren mesafesi) seviyelerini yükselt; seviyeler `localStorage`'da saklanır
- **Kamera açıları:** takip, kaput, iç kamera ve uzak görünüm (`V` ile veya KAM düğmesiyle)
- **Grafik kalite ayarı:** Çok Düşük (eski telefonlar) / Düşük / Orta / Yüksek; gölge, yansıma, bitki örtüsü ve araç modeli detayını cihaza göre ayarlar (Yüksek ayrıca kalıcı tekerlek izleri bırakır)
- **Ayarlar menüsü:** uzak detay azaltma, FPS göstergesi, hareket bulanıklığı açma/kapama ve yoğunluk ayarı, römork ve sinematik kamera açma/kapama
- **Hareket bulanıklığı:** hız ve kamera hareketine göre sahneyi bulanıklaştırır; ayarlardan kapatılabilir veya %0-200 aralığındaki kaydırıcıyla yoğunluğu ayarlanabilir (varsayılan %100)
- **Sinematik finish kamerası:** yarış bitince aracın etrafında dönen sinematik kamera (ayarlardan kapatılabilir, dokunarak/Enter ile atlanabilir)
- **Gerçekçi sürüş hissi:** yaylı süspansiyon, çamura batma ve yavaşlama, eğimden hızla çıkınca havaya kalkma ve inişte süspansiyon sıkışması
- Prosedürel arazi, karla kaplı dağ, çamur alanları, dağ sınırı, ağaçlar, kayalar, drift fiziği, toz partikülleri, minimap, hız göstergesi
- Klavye, fare ve dokunmatik kontroller; WebAudio ile üretilen motor ve çarpma sesleri

## Kontroller

| Tuş | İşlev |
| --- | --- |
| W / ↑ | Gaz |
| S / ↓ | Fren / geri |
| A D / ← → | Direksiyon |
| Boşluk | El freni |
| R | Aracı kurtar |
| P / Esc | Duraklat |
| C | Kamerayı sıfırla |
| Fare sürükle | Kamerayı döndür (tekerlek: yakınlaştır, çift tık: sıfırla) |

Dokunmatik cihazlarda ekran tuşları görünür.

## Yerelde çalıştırma

Herhangi bir statik sunucu yeterlidir:

```bash
python3 -m http.server 8080
# veya
npm start
```

Ardından `http://localhost:8080` adresini aç. Three.js `vendor/` klasöründen yerel olarak yüklenir; internet gerekmez.

## Yayınlama (Vercel)

Proje tamamen statik olduğu için Vercel'de build ayarı gerekmez:

1. Vercel'de **Add New → Project** ile bu depoyu içe aktar.
2. Framework Preset: **Other**, Build Command: boş, Output Directory: `.` (kök dizin).
3. Deploy et.

## Yapı

```
index.html          Arayüz, HUD ve overlay'ler
styles.css          Stiller
src/main.js         Oyunun tamamı (sahne, fizik, modlar, garaj, ses)
vendor/three.module.js  Three.js r160
```

## Teknolojiler

- [Three.js](https://threejs.org/) r160 (MIT)
- Saf JavaScript (ES modülleri), CSS ve WebAudio; derleme adımı yok
