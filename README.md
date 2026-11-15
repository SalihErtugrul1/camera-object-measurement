# camera-object-measurement
Telefon kamerasıyla A4 kağıdı üzerindeki nesneleri ölçme, sınıflandırma ve anlık web panelinde izleme sistemi.

## Geliştirme

```bash
npm install
npm run dev
```

Supabase bağlantısını açmak için `.env.example` dosyasını `.env.local` olarak kopyalayıp proje URL'si ve anonim anahtarı girin. Ardından `supabase/schema.sql` içeriğini Supabase SQL Editor'da çalıştırın. Değişkenler tanımlı değilse uygulama yerel demo verileriyle çalışır.

Telefon kamerası yalnızca HTTPS veya `localhost` üzerinde kullanılabilir.
