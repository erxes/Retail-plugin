# pos

The till a store sells on, with the internet down too. A shop downloads it as an app: `desktop/` for
a Windows POS machine, `mobile/` for an Android tablet or POS machine and for an iPad. Every device is
a till of its own: the app holds the till (`ui/`), its hub (`server/`) and the hub's SQLite file, so no
till needs another one, a server in the store or a developer to set it up. The hub came from the sales
plugin's, with the restaurant parts (kitchen, waiting screen, tables, kiosk), sales' pricing plans and
its loyalty left out.

## Setting a device up

- A manager presses «Төхөөрөмж нэмэх» on the place's Tills tab: a QR, a link and a code, good for a
  day and one device. The link is retail's own page `/pos`, which leads to the right download and
  opens the app with the code (`erxes-pos://connect?url=…&code=…`). The till shows where the link
  leads and connects when the cashier presses «Холбох», never by itself: any web page can open a link.
- `configs.connect` sends the code to `/pos-client/connect` with the device's own key and keeps the
  token it gets. The key is made once (`device` table), and each address is told another one hashed
  from it. The same code can go again when its answer was lost, and a device set up anew comes back as
  the same till.
- A POS stays with the address it was connected to: any address could say it has that POS. Only its
  admin, signed in on the device, moves it. `configs.remove` takes a POS off the device once erxes has
  all of it, and one that sold here only for its admin.
- A till retail no longer takes (401) reads `connection: 'disconnected'`: it sells on, keeps its
  sales, and sends them once it is connected again. `DEVICE_DISCONNECTED` is its code, as
  `UNAUTHORIZED` is the cashier's own sign-in. `elsewhere` names the device's other POSes that still
  have something to send.
- From the second till on, the device's number is in its order numbers: `20261224_2.0001`.

## The hub

- `server/` is shaped like `api/`: Express 5, oRPC procedures in `server/src/router.ts`, Drizzle on
  SQLite. One source runs in two places, and `server/src/device.ts` is all it knows of either: Node
  (`main.ts`, `nodeDevice.ts` on `node:sqlite`), as the Windows app's own process or in development,
  and a web worker of a tablet app's page (`worker/worker.ts`), which reaches the database and the
  network through the page (`worker/messages.ts`). Nothing the worker runs may be Node's alone.
- The hub and the till keep to ES2023 (`tsconfig.json`), as there are no polyfills: the oldest they run
  in are Android's WebView 111 and iPadOS 16.4, whose SQLite is 3.39.
- `db` is one connection: a transaction holds it whole, so inside one only its `tx` answers; `db`
  there would wait for itself. A statement that fails ends its transaction, caught or not.
- The hub talks to retail only over `/pos-client`, signed with the device's token, and parses every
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
  and `return` once given back. Who settles it owns the sale. What a payer paid online stays on the
  order (`invoices/online.ts`): a cashier takes back only what they typed.
- Paid orders go to retail through an outbox (`sync/push.ts`), one push at a time per POS, each with its
  tax receipt: an order waits for a receipt still to come. A push that does not get in goes again in
  halves, so one bad order holds no other back; what retail refused goes again every hour.
- A cash-up (cover) is the control that catches missing money, so the hub owns its facts: its
  dates and what its cashier's paid orders took come from `covers.fetchAmounts`, never from the
  till, which sends only what was counted. A return comes off the cash-up its money was given back
  in, of the cashier whose cash gave it (`returnInfo.givenBy`), whoever had sold it: the admin's form
  starts with who sold last (`orders.likelyGiver`). The cashier ends a cash-up from its form («Хаалт
  дуусгах»): saved, confirmed and sent to the office in one press. An admin's cleanup of old orders
  leaves the ones whose sale or return no confirmed cash-up has counted.
- Stock: the hub fetches the free stock of the goods the store has from `/pos-client/remainders`,
  a product left out having none, takes paid orders off it, and with `checkRemainder` sells no
  more than it, offline too. The till shows what there is first and draws cards as they are
  scrolled to; a scan or a typed barcode adds the product, and a cart line counts pieces and adds
  a whole box at once.
- Coupons and gift vouchers (`server/src/codes`): the cashier types or scans a code; retail says which
  of the two it is and holds it for the order, so putting one on needs the internet and selling with it
  does not. The coupon stays on the order, its share on each line (`orders/lines.ts`), and nothing comes
  off below its least. The voucher is a payment the cashier typed, as cash is, and a returned sale gives
  that part back on it, never as cash. Taken off, a code is free once retail hears of it; an order
  retail may hold one for (`codesHeld`) lets it go before it is deleted, which waits for the internet.
- eBarimt: the hub issues receipts at the shop's PosAPI with retail's own builder
  (`@retail/api/ebarimt`), waiting 30 s for its answer (`server/src/ebarimt`). A receipt that went out
  with no answer may have been issued: it never goes again by itself, and says so for the cashier. A hub
  told to stop first finishes what it sends, for 12 s at most. `localhost` in the config's PosAPI
  address is the till itself: for a store with tablets, give the address of the computer PosAPI runs on.
- `clockOff` (`clock.ts`) tells the cashier that the device's clock is wrong: it dates the sales.

## The till

- `ui/` is a single-page app on erxes-ui, one build for every device: its components,
  `PageHeader`, `AppLayout`, `RecordTable`, `toast`, `@tabler/icons-react`, and its theme
  (`ui/src/styles.css` imports `erxes-ui/styles.css` and adds only the till's big text sizes and
  the thermal print CSS). The till runs without web, so it mounts erxes-ui's translations itself
  (`ui/src/i18n`) and `NuqsAdapter` for URL state. Data goes through `ui/src/lib/orpc.ts` and the
  atoms in `ui/src/store`; queries run without a network, as the hub is on the device.
- `ui/src/device` says which app the till runs in: `TillApp` is what each gives it (printers, setup
  links, updates, sharing), a browser gives none. On a tablet the page starts the hub in its worker and
  answers it (`ui/src/hub`).
- Everything prints through `usePrint` (`ui/src/modules/print`), one paper at a time, on the printer
  and paper width picked in Settings › Төхөөрөмж. A tablet has no printer of its own: its first print
  asks which one to use. `@page` has no size: the app sets the paper.

## The apps

- `desktop/` is Electron around the hub's bundle and the till's build, on 127.0.0.1:3489 or the next
  free port. The till sees it as `window.erxesPos`. Its data is in `%APPDATA%/erxes POS`: `pos.db`,
  and `logs/pos.log`, which says which sheet each receipt was printed on. Closed, it stays in the
  tray, so waiting sales still go out. `pnpm app:windows` makes `erxes-POS-Setup.exe`, on a Mac too;
  `pnpm --filter @retail/pos-desktop test:app` walks the packaged app.
- «Бусад төхөөрөмжөөс нээх» lets an iPad or another computer of the store open a Windows till in its
  browser. Only the device itself is connected to a POS; another one reads nothing of it before a
  cashier signs in there, and its sign-ins are checked one at a time.
- `mobile/` is Capacitor around the till's build. On each platform its plugin `Till` has the database
  (`Database.kt`, `Database.swift`) and the printers: the page's print view as ESC/POS, or the tablet's
  own print dialog.
- `mobile/android` prints over Bluetooth, USB or the network, and packs its own SQLite. `pnpm
  app:android` makes `erxes-POS.apk`; it needs JDK 21 and an Android SDK. `pnpm --filter
  @retail/pos-mobile test` and `test:device` (a device or emulator) test it.
- `mobile/ios` prints on the network or by AirPrint, as iPadOS gives an app no other printer. `pnpm
  app:ipad` opens it in Xcode, which signs and installs it as an app of its own, `erxes POS dev`, its id
  `io.erxes.pos.dev.<team>`: Apple gives an id to the first team that takes it, so `io.erxes.pos` is only
  for the App Store's build (README.md). `pnpm --filter @retail/pos-mobile test:ipad` tests it on a
  simulator.
- The Windows and Android apps look for updates in the rolling release `pos` of this repo, where
  `.github/workflows/pos-apps.yml` puts them when a tag `pos-v1.2.3` is pushed. An iPad gets its apps
  from the App Store, where this one is not yet: until it is, `/pos` sends a shop's iPad to a Windows
  till (`api/src/modules/pos/setup/steps.ts`).

## Working on it

- Lint: every preset rule for `api/` holds for `pos/server/` and `pos/desktop/`; `pos/ui/` gets every
  React rule of `ui/`, but not the ones that keep a plugin page on erxes-ui (`vite.config.ts`).
- Schema: edit `server/src/db/schema.ts`, then run `pnpm db:generate` in `pos/server`. It also writes
  `drizzle/migrations.json`, the one file the hub applies on start, as a tablet has no folder to read
  them from; `pnpm check:generated` fails on drift.
- Development: `pnpm dev:pos` runs the hub on 3489 and the till on 3488, which proxies `/rpc` to the
  hub. Connect it with a link from the web, as a shop does. `pnpm --filter @retail/pos-desktop dev` runs
  the Windows app from source, with its own data.
- A tablet's app connects to a development erxes too: type the code, then the address `<this machine's
  IP>:<the API's port>`. An address of the local network is taken as http, any other as https.
- To open the development till from a tablet: build it (`pnpm --filter @retail/pos-ui build`), put
  `UI_DIR=../ui/dist` and `HOST=0.0.0.0` in `pos/server/.env` and open `http://<this machine's IP>:3489`.
- Plain http on the store's network is no secure context, so the till gets its ids from `uuid`, never
  `crypto.randomUUID`, and copying through `navigator.clipboard` may fail.
