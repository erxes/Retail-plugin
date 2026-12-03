# Retail

Жижиглэн худалдааны erxes plugin: бараа, нөөц, касс, үнэ, урамшуулал, анализ.
`api/` нь API (Express 5, oRPC, Drizzle, Postgres), `ui/` нь erxes web-ийн ачаалдаг
Module Federation remote.

## Шаардлага

- **Node 26** (`.node-version`). `node -v` 26 биш бол: `nvm install 26 && nvm use 26`
  (эсвэл `fnm use`).
- **pnpm 11.5.2**: `npm install -g pnpm@11.5.2`
- **erxes core** (`postgre` салбар) локал дээр асаалттай: Postgres (`5434`), core API
  (`3400`), web. Plugin core-ийн өгөгдлийн санг хуваалцаж, core-оор дамжин нэвтэрдэг.
- Тест болон `pnpm check:rls`-д Postgres superuser болон `psql` хэрэгтэй.

## 1. Package суулгах

```bash
pnpm install
```

## 2. Core-ийг бэлдэх

Core-ийн repo дээр нэг удаа:

```bash
# Plugin-ий Postgres role үүсгэнэ: erxes_plugin_retail. Хэвлэсэн нууц үгийг DATA_URL-д хийнэ.
pnpm db:plugin-role retail
```

Core-ийн `.env`-д:

```bash
# retail plugin-ий нууц, 32+ тэмдэгт. Энэ repo-ийн PLUGIN_SECRET-тэй ижил байна.
CORE_PLUGIN_KEYS=retail:<32+ тэмдэгттэй нууц>
# Хөгжүүлэлтэд core plugin-ийг байгууллагад автоматаар суулгана.
PLUGINS_AUTO_INSTALL=true
```

Дараа нь core-оо дахин асаана.

## 3. `.env`

```bash
cp .env.example .env
```

| Хувьсагч                      | Утга                                                                                         |
| ----------------------------- | -------------------------------------------------------------------------------------------- |
| `PORT`                        | API-ийн порт, `3399`                                                                         |
| `DATA_URL`                    | Plugin-ий role-оор Postgres: `postgres://erxes_plugin_retail:<нууц үг>@127.0.0.1:5434/erxes` |
| `CORE_URL`                    | Core-ийн хаяг, `/core/v1`-гүй: `http://localhost:3400`                                       |
| `PLUGIN_SECRET`               | Core-ийн `CORE_PLUGIN_KEYS` дахь `retail:`-ийн дараах нууц (32+ тэмдэгт)                     |
| `PUBLIC_URL`                  | Core болон browser энэ API-д хүрэх хаяг: `http://localhost:3399`                             |
| `UI_ENTRY_URL`                | UI remote: `http://localhost:3099/remoteEntry.js` (`pnpm dev:ui`)                            |
| `LOG_LEVEL`                   | Заавал биш: `info` (анхдагч), `debug`, `silent` гэх мэт                                      |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Заавал биш: trace илгээх OTLP collector                                                      |

Утга буруу эсвэл дутуу бол API асахдаа zod алдаа өгнө (`api/src/config.ts`).

## 4. Асаах

Хоёр терминалд:

```bash
pnpm dev:api   # http://localhost:3399, файл өөрчлөгдөхөд дахин асна
pnpm dev:ui    # http://localhost:3099/remoteEntry.js
```

API асахдаа migration-уудаа ажиллуулж, manifest-ээ core-д бүртгүүлээд, дараа нь
сервер асна. `core at ... did not take the manifest` гэвэл `CORE_URL`, `PLUGIN_SECRET`
болон core асаалттай эсэхийг шалгана.

Web-д нээх: `http://localhost:3500/retail`. Web remote-ийг
manifest-ийн `UI_ENTRY_URL`-аас авна, эсвэл web-ийн
`PUBLIC_PLUGINS=retail_ui@http://localhost:3099/remoteEntry.js`-аас.

Шалгах: `curl http://localhost:3399/health`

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

## Build ба Docker image

```bash
pnpm build                          # api/dist ба ui/dist
pnpm image:context                  # build + .runtime (production node_modules)
docker build -t retail-plugin .     # API нь UI-г /ui дээр өөрөө өгнө
```

Image дотор `DATA_URL`, `CORE_URL`, `PLUGIN_SECRET`, `PUBLIC_URL`-ийг дамжуулна.
Порт `3399`, health check `/health`.
