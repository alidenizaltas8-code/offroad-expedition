# AGENTS.md — Offroad Expedition

## Proje Özeti
**Offroad Expedition**, harici varlık dosyası kullanmayan, tarayıcıda çalışan statik bir 3D offroad oyunudur. Arazi, araçlar, garaj, fizik ve sesler çalışma anında üretilir; derleme (build) adımı yoktur ve Three.js (`r160`) yerel olarak `vendor/` dizininden import map aracılığıyla yüklenir.

## Dizin ve Dosya Yapısı
- `index.html`: Sayfa iskeleti, import map (`"three": "./vendor/three.module.js"`), HUD, mod/araç/grafik seçimleri ve overlay ekranları (`#overlay-start`, `#overlay-pause`, `#overlay-garage`, `#overlay-end`).
- `styles.css`: Tam ekran viewport yerleşimi, HUD stilleri, overlay panelleri, responsive kurallar ve dokunmatik kontrol stilleri.
- `src/main.js`: Sahne, fizik, oyun modları, garaj akışı, kamera açıları, grafik kalitesi ve WebAudio ses üretimi.
- `vendor/three.module.js`: Yerel Three.js `r160` ES modülü (çevrimdışı/yerel çalışmayı sağlar).
- `package.json`: `"type": "module"` tanımlı paket dosyası ve `npm start` betiği.
- `README.md`: Özellikler, kontroller, yerel çalıştırma ve Vercel statik yayınlama bilgileri.

## Çalıştırma ve Doğrulama
- **Yerel sunucu:** `npm start` veya `python3 -m http.server 8080` komutunu çalıştırıp tarayıcıda `http://localhost:8080` adresini aç.
- **Bağımlılık kurulumu:** Harici npm paket kurulumu veya bundler adımı yoktur; değişiklikleri tarayıcıda konsol hatası (`console.error` / ağ hatası) olmadan doğrulayın.
- **Yayınlama:** Statik yapıdadır (Vercel'de Framework Preset: `Other`, Build Command: boş, Output Directory: `.`).

## Geliştirme Kuralları ve Dikkat Edilecekler
- **Sıfır derleme ve yerel Three.js:** Yeni özellik eklerken build aracı veya harici CDN zorunluluğu getirmeyin; `vendor/three.module.js` üzerinden ilerleyin.
- **UI ve durum senkronizasyonu:** `index.html` üzerindeki buton/ID'ler ve `styles.css` sınıf adları (`playing`, `paused`, `finished`, `garage`, `touch-device`, `hidden`, `active`, `selected`) `src/main.js` durumlarıyla uyumlu kalmalıdır.
- **Mod, araç ve kalite seçenekleri:** **Yarış** (10 kontrol noktası) ve **Freestyle** modlarını; **Buggy** ve **240 Wagon** ("İsveç Kutusu") araçlarını; **Çok Düşük**, **Düşük**, **Orta** ve **Yüksek** grafik kalite seçeneklerini bozmadan koruyun.
- **Çoklu girdi desteği:** Klavye (`W/A/S/D` veya yön tuşları, `Boşluk`, `R`, `P/Esc`, `C`, `V`, `F`), fare (sürükle, tekerlek, çift tık) ve dokunmatik ekran kontrollerinin davranışını dikkate alın.
- **Dil:** Kullanıcı arayüzü metinleri ve dokümantasyon Türkçedir; yeni UI metinlerinde ve açıklamalarda Türkçe kullanın.
