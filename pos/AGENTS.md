# pos

The POS hub: one per store hall, selling while the internet is down. It came from the sales
plugin's hub, with the restaurant parts (kitchen, waiting screen, tables, kiosk), sales' pricing
plans and its loyalty left out.

- `server/` is the hub's API, shaped like `api/`: Express 5, oRPC procedures in
  `server/src/router.ts`, Drizzle on a local SQLite file through libSQL (`DATA_URL`). Settings
  come from `server/src/config.ts` only; `RETAIL_URL` is the retail API it syncs with.
- The hub talks to retail only over `/pos-client`, signed with the POS token, and parses every
  answer with the schemas in `api/src/modules/pos/client/contract.ts` (`@retail/api/pos-client`).
- The config carries every product on sale (thirteen thousand and more) with its box, all its
  barcodes, shelf price and price list tiers; the hub parses it once a pull (`configs/stored.ts`).
  The hub prices a sale as retail does, offline too: the lowest of the shelf price and each tier the
  product's quantity reaches (`server/src/orders/lines.ts`). The cashier's direct discount comes
  off that, within their role's limit.
- What erxes saves reaches the till with no one pressing Sync: the hub asks for the POS's
  `configRevision` every 30 s and pulls the config when it moved (`configs/stored.ts`).
- Cashiers sign in with their email and the till password retail keeps for them. The hub checks
  it against the hash in the config, so sign-in works offline (`server/src/auth`).
- An order is `new` until paid, `pending` when kept to pay later (`save`), `complete` once paid
  and `return` once given back. Paid orders go to retail through an outbox, with their receipts.
- A cash-up (cover) is the control that catches missing money, so the hub owns its facts: its
  dates and what its cashier's paid orders took come from `covers.fetchAmounts`, never from the
  till, which sends only what was counted. The cashier ends it from the form («Хаалт дуусгах»):
  saved, confirmed and sent to the office in one press.
- Stock: the hub fetches the free stock of the goods the store has from `/pos-client/remainders`,
  a product left out having none, takes paid orders off it, and with `checkRemainder` sells no
  more than it, offline too. The till shows what there is first and draws cards as they are
  scrolled to; a scan or a typed barcode adds the product, and a cart line counts pieces and adds
  a whole box at once.
- eBarimt: the hub issues receipts at the shop's PosAPI with retail's own builder
  (`@retail/api/ebarimt`) and pushes them with their order (`server/src/ebarimt`).
- `ui/` is the till, a single-page app the hub serves (`UI_DIR`), on erxes-ui: its components,
  `PageHeader`, `AppLayout`, `RecordTable`, `toast`, `@tabler/icons-react`, and its theme
  (`ui/src/styles.css` imports `erxes-ui/styles.css` and adds only the till's big text sizes and
  the thermal print CSS). The till runs without web, so it mounts erxes-ui's translations itself
  (`ui/src/i18n`) and `NuqsAdapter` for URL state. Data goes through `ui/src/lib/orpc.ts` and the
  atoms in `ui/src/store`.
- Lint: every preset rule for `api/` holds for `pos/server/`; `pos/ui/` gets every React rule of
  `ui/`, but not the ones that keep a plugin page on erxes-ui (`vite.config.ts`).
- Schema: edit `server/src/db/schema.ts`, then run `pnpm db:generate` in `pos/server`. The hub
  applies migrations on start; `pnpm check:generated` fails on drift.
- Development: `RETAIL_URL=http://localhost:3391 pnpm dev:pos` runs the hub on 3489 and the till
  on 3488, which proxies `/rpc` to the hub. `RETAIL_URL` can go in `pos/server/.env`.
- A till on another device (a tablet, the store's PC) opens the hub itself: build the till
  (`pnpm --filter @retail/pos-ui build`), put `UI_DIR=../ui/dist` in `pos/server/.env` and open
  `http://<this machine's IP>:3489` there.
- Plain http on the store's network is no secure context, so the till gets its ids from `uuid`,
  never `crypto.randomUUID`, and copying through `navigator.clipboard` may fail.
- Image: `pnpm image:pos-context`, then `docker build -f pos/Dockerfile .` from the repo root;
  `deploy/compose.yaml` runs it in a store.
