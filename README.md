# LDV

Webbappen för La Dolce Vita, Sankt Anton 2027. Publiceras på [ldv.nu](https://ldv.nu) med GitHub Pages. `www.ldv.nu` omdirigeras till `ldv.nu`.

## Delar

- `index.html`: deltagarappen. Inloggning med engångskod via e-post.
- `admin.html`: administrationen för reseledningen.
- `reseinfo-offline.html` och `sw.js`: sparad reseinformation utan uppkoppling.
- `js/`: appens moduler. Ingen byggprocess. Filerna publiceras som de är.
- `supabase/migrations/`: databasändringar för version 3 och admin 4.0, i körordning (filnamnet).
- `supabase/functions/ldv-zoo-portrait/`: Edge Function för porträtt i The Zoo.
- `database/` och `sql/`: äldre schema och migrationer (001–016), sparade som historik.

## Miljöer

Test och produktion är helt separata.

| | Produktion | Test |
|---|---|---|
| Repo | `henkob/ldv` (publikt) | separat privat repo |
| Webbplats | ldv.nu, GitHub Pages | test.ldv.nu, Cloudflare Pages |
| Databas | Supabase-projekt för produktion | eget Supabase-projekt |

`js/supabase-client.mjs` väljer databas efter adress. Bara `ldv.nu` och `www.ldv.nu` använder produktionen. Alla andra adresser använder testmiljön. Nycklarna i filen är publika (publishable) och skyddas av inloggning och RLS.

## Statistik

Google Tag Manager laddas bara på ldv.nu och www.ldv.nu, och bara efter aktivt samtycke i kakbannern (`js/consent.js`). Inga deltagaridentifierare eller andra personuppgifter skickas. Admin laddar ingen extern statistik.

## Driftsättning

Varje push till `main` publicerar hela repot via `.github/workflows/static.yml`. Ändringar görs i en gren och slås samman först efter godkännande. Rollback: revert av sammanslagningen.
