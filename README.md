# Retail

Жижиглэн худалдааны erxes plugin: бараа, нөөц, касс, үнэ, урамшуулал, анализ.
`api/` нь API (Express 5, oRPC, Drizzle, Postgres), `ui/` нь erxes web-ийн ачаалдаг
Module Federation remote.

## Шаардлага

- **Node 26** (`.node-version`). `node -v` 26 биш бол: `nvm install 26 && nvm use 26`
  (эсвэл `fnm use`).
- **pnpm 11.5.2**: `npm install -g pnpm@11.5.2`
- **Docker** (Compose v2). Core-ийг (Postgres, API, web) нийтлэгдсэн image-ээс асаана;
  core-ийн repo хэрэггүй.
- Тест болон `pnpm check:rls`-д Postgres superuser болон `psql` хэрэгтэй.

## 1. Package суулгах

```bash
pnpm install
```

## 2. Нэг удаа бэлдэх

```bash
dev/setup.sh
```

Core-ийн түлхүүрийг `dev/secrets`-д, нууц үгсийг `dev/.env`-д бичиж, шинэ өгөгдлийн сан
үүсгэн migration ажиллуулж, `erxes_plugin_retail` role үүсгээд энэ repo-ийн `.env`-ийг бичнэ.
Байгаа файлыг өөрчлөхгүй. Core-ийн checkout-ийн өгөгдлийн санг үргэлжлүүлэн ашиглах бол
`dev/.env`-д `POSTGRES_VOLUME=<тэр volume>` болон тэр core-ийн нууцуудыг бичнэ.

## 3. Асаах

```bash
pnpm dev        # core (Docker) + retail API + UI
pnpm dev:stop   # core-ийн контейнерүүдийг зогсооно
```

| Хаяг                                   | Юу                                       |
| -------------------------------------- | ---------------------------------------- |
| `http://localhost:3500/retail`         | Web (core-ийн UI, retail дотроо)         |
| `http://localhost:3400`                | Core API (`CORE_URL`)                    |
| `http://localhost:3399`                | Retail API, файл өөрчлөгдөхөд дахин асна |
| `http://localhost:3099/remoteEntry.js` | Retail UI remote                         |
| `127.0.0.1:5434`                       | Postgres                                 |

Core-ийн image-ийг `CORE_API_IMAGE`, `CORE_WEB_IMAGE`-ээр (`dev/.env`) солино; анхдагч нь
`ghcr.io/erxes/erxes-api:postgre`, `ghcr.io/erxes/erxes-web:postgre`. Шинэчлэх:
`docker compose -f dev/compose.yml --env-file dev/.env pull`.

API асахдаа migration-уудаа ажиллуулж, manifest-ээ core-д бүртгүүлнэ.
`core at ... did not take the manifest` гэвэл `docker compose -f dev/compose.yml --env-file dev/.env logs core`-ийг харна.

`.env`-ийн хувьсагчид:

| Хувьсагч                      | Утга                                                                                         |
| ----------------------------- | -------------------------------------------------------------------------------------------- |
| `PORT`                        | API-ийн порт, `3399`                                                                         |
| `DATA_URL`                    | Plugin-ий role-оор Postgres: `postgres://erxes_plugin_retail:<нууц үг>@127.0.0.1:5434/erxes` |
| `CORE_URL`                    | Core-ийн хаяг, `/core/v1`-гүй: `http://localhost:3400`                                       |
| `PLUGIN_SECRET`               | `dev/.env`-ийн `RETAIL_PLUGIN_SECRET` (32+ тэмдэгт)                                          |
| `PUBLIC_URL`                  | Core болон browser энэ API-д хүрэх хаяг: `http://localhost:3399`                             |
| `UI_ENTRY_URL`                | UI remote: `http://localhost:3099/remoteEntry.js`                                            |
| `LOG_LEVEL`                   | Заавал биш: `info` (анхдагч), `debug`, `silent` гэх мэт                                      |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Заавал биш: trace илгээх OTLP collector                                                      |

Утга буруу эсвэл дутуу бол API асахдаа zod алдаа өгнө (`api/src/config.ts`).

## Өгөгдлийн сан

```bash
pnpm db:generate   # api/src/db/schema.ts өөрчилсний дараа migration үүсгэнэ
pnpm db:migrate    # API асаалгүйгээр migration ажиллуулна
```

Хүснэгт бүр `retail_`-аар эхэлж, `org_id` болон RLS-тэй байна (`AGENTS.md`).

## Шалгалт ба тест

```bash
pnpm exec vp run check   # формат, lint, төрөл, knip, React Doctor, migration зөрүү (~10 с)
pnpm exec vp run fix     # формат ба lint-ийг автоматаар засна

# Тест ба RLS шалгалт жинхэнэ Postgres дээр. Superuser URL өгнө.
export DATA_TEST_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres
pnpm exec vp run test
pnpm check:rls
```

## Касс (erxes POS апп)

Дэлгүүр кассаа өөрөө татаж суулгана: Windows POS машинд `erxes-POS-Setup.exe`, Android таблет болон
POS машинд `erxes-POS.apk`. iPad-ийн апп бэлэн, гэхдээ App Store-д хараахан гараагүй. Касс бүр
интернэтгүй үед ч бие даан зарна. Холбох нь: веб дээр Агуулах, дэлгүүр › дэлгүүрийн карт › «Касс» ›
«Төхөөрөмж нэмэх» дарж, гарсан холбоосыг касс болгох төхөөрөмж дээр нээнэ. Дэлгэрэнгүйг
`pos/AGENTS.md`-ээс харна.

```bash
pnpm dev:pos        # хөгжүүлэлт: касс http://localhost:3488 дээр
pnpm app:windows    # pos/desktop/release/erxes-POS-Setup.exe (Mac дээр ч болно)
pnpm app:android    # pos/mobile/dist/erxes-POS.apk (JDK 21, Android SDK хэрэгтэй)
pnpm app:ipad       # iPad-ийн аппыг Xcode дээр нээнэ (Mac дээр)
```

Шинэ хувилбар гаргахдаа `pos-v` угтвартай tag push хийнэ (`git tag pos-v1.2.3`): GitHub Actions
(`pos-apps.yml`) хоёр аппыг build хийж, `pos` release-д тавина. Татах холбоос болон суулгасан аппын
шинэчлэлт тэндээс явна.

Анхны release-ээс өмнө Android-ийн гарын үсгийн түлхүүрийг нэг удаа үүсгэж, GitHub-ийн `pos-release`
environment-д хадгална. Тэр environment-ийг зөвхөн `pos-v*` tag, зөвшөөрөл өгөх хүнтэй болгоно.
`pos.keystore` файл, нууц үгээ нөөцөлнө: алдвал суулгасан аппууд дахин шинэчлэгдэхгүй.

```bash
keytool -genkeypair -keystore pos.keystore -alias erxes-pos -keyalg RSA -keysize 4096 \
  -validity 20000 -dname "CN=erxes POS"
base64 -i pos.keystore | gh secret set POS_KEYSTORE_BASE64 --env pos-release
gh secret set POS_KEY_ALIAS --env pos-release --body erxes-pos
gh secret set POS_KEYSTORE_PASSWORD --env pos-release   # нууц үгээ бичнэ
gh secret set POS_KEY_PASSWORD --env pos-release        # дээрхтэй ижил
```

### iPad

Өөрийн iPad дээр туршихад Mac, Xcode, кабель, Apple ID хэрэгтэй:

1. `pnpm app:ipad` Xcode-г нээнэ. App › Signing & Capabilities › Team дээр Apple ID-аа нэмж сонгоно.
2. iPad-аа кабелиар холбож, дээд талын жагсаалтаас сонгоод ▶ дарна. Эхний удаа iPad дээрээ
   Settings › Privacy & Security › Developer Mode-ийг асааж, Settings › General › VPN & Device
   Management дотор Apple ID-даа Trust дарна.
3. Нээгдсэн «erxes POS dev» апп дээр erxes-ийн гаргасан код, хаягийг бичиж холбоно. Өөрийн Mac дээрх
   erxes-ийн хаяг нь `<Mac-ийн IP>:<API-ийн PORT>`, iPad нь нэг Wi-Fi-д байна.

Үнэгүй Apple ID-аар суулгасан апп 7 хоног нээгдэнэ. Дахин ▶ дарахад сунгагдах ба борлуулалт нь үлдэнэ.

Дэлгүүр iPad-ийн аппыг зөвхөн App Store-оос авна, тийш гаргахад Apple Developer Program-ын бүртгэл
хэрэгтэй. `pnpm app:ipad`-ийн дараа ингэж архивлаад, Xcode-ийн Distribute App-аар илгээнэ:

```bash
xcodebuild archive -project pos/mobile/ios/App/App.xcodeproj -scheme App \
  -destination generic/platform=iOS -archivePath erxes-POS.xcarchive -allowProvisioningUpdates \
  APP_ID=io.erxes.pos APP_NAME="erxes POS" DEVELOPMENT_TEAM=<багийн дугаар> \
  MARKETING_VERSION=1.2.3 CURRENT_PROJECT_VERSION=1002003
open erxes-POS.xcarchive
```

App Store-д гармагц `/pos` хуудасны iPad хэсгийг (`api/src/modules/pos/setup/steps.ts`) солино.

## Build ба Docker image

```bash
pnpm build                          # api/dist ба ui/dist
pnpm image:context                  # build + .runtime (production node_modules)
docker build -t retail-plugin .     # API нь UI-г /ui дээр өөрөө өгнө
```

Image дотор `DATA_URL`, `CORE_URL`, `PLUGIN_SECRET`, `PUBLIC_URL`-ийг дамжуулна.
Порт `3399`, health check `/health`.
