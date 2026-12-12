# Harf Düellosu

Arkadaşlarınla gerçek zamanlı oynanan harf ve ipucu yarışı. Abone olan kullanıcılar oda kurar, diğerleri 6 haneli kodla katılır. Her turda bir harf ve bir ipucu gelir. En hızlı doğru cevabı veren en çok puanı alır.

## Çalıştırma

Gereksinim: Node.js 24 veya üstü (TypeScript dosyaları derlemeden doğrudan çalışır).

```bash
npm install
npm run dev      # arayüz: http://localhost:5173  (sunucu: 3001)
npm test         # birim testleri
npm run typecheck
```

Production için tek port:

```bash
npm run build && npm start   # http://localhost:3001
```

## Nasıl oynanır
1. Kayıt ol. Oda kurmak için "Deneme aboneliğini başlat"a bas (Stripe gelene kadar geçici).
2. Oda kur ve kodu arkadaşlarınla paylaş (en fazla 6 kişi).
3. Her harf için 20 saniyen var. Yanlış cevapta tekrar deneyebilirsin, istersen pas geçersin.
4. Puan = kalan süreye göre 10–100 arası, harfi ilk bilene +50 bonus. 10 harfin sonunda en yüksek puan kazanır.

## Mimari

```
Tarayıcı (React + Vite)  ⇄  Socket.IO  ⇄  Node.js sunucusu
                                            ├─ server/game.ts   oyun mantığı (saf, test edilebilir)
                                            ├─ Odalar           bellekte (sunucu kapanınca silinir)
                                            └─ server/db.ts     SQLite: kullanıcılar ve oturumlar (data/dev.db)
```

| Klasör | İçerik |
|---|---|
| `server/` | HTTP API (`/api/register`, `/api/login`, `/api/logout`, `/api/me`, `/api/subscribe`) ve Socket.IO olayları |
| `server/game.ts` | `Room`, `RoomManager`, puanlama, Türkçe cevap karşılaştırma |
| `server/data/questions.ts` | Başlangıç soru bankası |
| `shared/types.ts` | Sunucu ve arayüzün ortak tipleri |
| `client/src/` | React ekranları: giriş, ana sayfa, lobi, oyun, sonuç |
| `tests/` | Vitest testleri |

**Güvenlik notları:** Şifreler scrypt ile özetlenerek saklanır. Oturum token'ı HttpOnly cookie'de tutulur. Cevap kontrolü sadece sunucuda yapılır ve doğru cevap, tur bitmeden tarayıcıya hiç gönderilmez.

### Socket.IO olayları
| İstemci → sunucu | Açıklama |
|---|---|
| `room:create` | Oda kur (sadece aboneler) |
| `room:join {code}` | Kodla katıl |
| `room:leave` | Odadan çık |
| `game:start` | Başlat / rövanş (sadece oda sahibi) |
| `game:answer {guess}` | Cevap gönder → `correct` / `wrong` |
| `game:pass` | Pas geç |

Sunucu, her değişiklikte her oyuncuya kendine özel `room:state` gönderir.

## Yol haritası
- [ ] Claude ile kategori bazlı soru üretimi (Spor, Tarih, Bilim…)
- [ ] Paslanan harflerin tur sonunda geri gelmesi
- [ ] Stripe ile gerçek abonelik
- [ ] Postgres'e geçiş ve kalıcı istatistikler
- [ ] Günlük turnuva ve liderlik tablosu
- [ ] Giriş denemelerine hız sınırı
- [ ] Playwright ile uçtan uca testler ve GitHub Actions CI
- [ ] Ajan ofisi: PM / backend / frontend / test ajanlarının PR ile katkı vermesi
