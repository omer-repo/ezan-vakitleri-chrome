# Ezan Vakitleri (Manifest V3)

Basit bir Chrome uzantısıdır; Aladhan API üzerinden günlük ezan vakitlerini alır, rozet ve popup'ta gösterir.

## Kurulum (Geliştirici Modu)

1. Chrome adres çubuğuna `chrome://extensions` yazın.
2. Sağ üstte **Geliştirici modu**'nu açın.
3. **Paketlenmemiş öğe yükle** butonuna tıklayın.
4. Bu klasörü (`ezan-vakitleri-mv3`) seçin.

## Ayarlar

- Popup sağ üstteki ⚙️ simgesinden veya `chrome://extensions` → Ayrıntılar → **Uzantı seçenekleri** ile açın.
- Şehir, ülke, hesaplama metodu ve yenileme sıklığını belirleyebilirsiniz.
- **Şimdi Güncelle** ile anlık tetikleme yapabilirsiniz.

## İzinler
- **storage**: Ayarlar ve son veriyi saklamak için.
- **alarms**: Periyodik olarak veri almak için.
- **notifications**: (İsteğe bağlı) bildirim göndermek için.
- **host_permissions**: `https://api.aladhan.com/*`

## Notlar
- Rozet, sıradaki vaktin kısaltmasını gösterir (İMS, GÜN, ÖĞL, İKN, AKŞ, YAT).
- İnternet hatası vb. durumlarda rozet `!` olur.
- Service Worker sürekli çalışmaz; alarm veya olaylarla uyanır (MV3 gereği).

Tarih: 2025-09-29