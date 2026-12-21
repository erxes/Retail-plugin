# Retail

Жижиглэн худалдаа: бараа, нөөц, касс, үнэ, урамшуулал, анализ

erxes Retail, first built for gem.mn (beverages) and run by Бүтэн Оргил (Buten Orgil, a
distributor with one big warehouse split into gates, store halls with tills, and delivery to
shops), from the erxes Retail product strategy (Phase 1 MVP). Retail owns what they sell with, each module with its own tables and
logic, as sales and core have theirs; branches stay core's units.

- Places (`api/src/modules/places`): a warehouse, a store or a gate, each a core branch with a row
  in `retail_places`; a gate is a branch under its warehouse. `places.open` («Агуулах нээх») opens
  a new one where it stands, its aimag and address, and makes its branch and gates in core
  (`units:write`). The map page counts warehouses and stores per aimag. A product sits at
  one gate per warehouse (`retail_product_places`). Stock lives at leaf places: a gate, a store, or
  a warehouse's unplaced goods; a warehouse's stock is its own plus its gates' (`leaves.ts`). Goods
  coming into a warehouse (a receipt, a transfer in, a return) land at each product's gate
  (`planOf` in `post.ts`).
- Products and categories are core's (core's decision 63): `api/src/modules/products` reads and
  writes core's catalog, a box as the `box` sub-unit, and keeps what only retail knows in
  `retail_product_terms`: the main supplier (a brand rep's scope), alcohol, city tax and the
  eBarimt classification code. An order line keeps its product as the order named it (name, code,
  barcode, unit, box, grams). erxes-ui's product pickers read them through
  `ui/src/modules/products/productQueries.ts`.
- Customers and companies (`api/src/modules/contacts`): suppliers, stores and buyers. erxes-ui's
  contact pickers read them through `ui/src/modules/contacts/contactQueries.ts`. Store visits,
  B2B stores and orders check the company or customer exists.
- Stock is core's: every record that moves goods is one core stock document, sent whole with
  `stockMoves.replace` and a version from the database clock (`stock/send.ts`). Stock documents
  (receipt, issue, transfer, write-off act, count) stay retail's records: posting one sends it,
  refused as 409 `INSUFFICIENT_STOCK` past what is free, and a transfer brings in the lots core
  took. Balances, lots and moves are read from core (`stock/core.ts`); core keeps no cost.
- Orders (`api/src/modules/selling`): a till's (`pos`), a rep's or the office's (`rep`), a shop's
  own (`portal`), or a place asking a warehouse for goods (`transfer`, to `toBranchId`). `branchId`
  is where the goods leave from. A draft holds its goods at their gates; `orders.accept` checks
  free stock (409 `SHORTAGE`) and credit (400 `CREDIT_REFUSED`), cuts or drops lines and makes one
  pick list per gate; once every list is done the order is ready (`readyAt`); shipped, its goods
  leave at what was picked and a sale is billed: `paidAt`, the eBarimt receipt, the charge of its
  total to the shop's credit (`credit`: due after the store's credit days; `cod`: due the delivery
  day) and earned points; delivered, the cash taken pays the debt back and refused lines come back
  as a received return; a transfer comes in at its destination. Cancelled and returned give back
  what it held or took. `syncOrder` (`sync.ts`) brings the points and credit an order has to
  what its status wants, and sends its core stock document (`<kind>_order`) once the transaction
  commits: its holds as `soonOut` at their gates, taken goods as `count` (less what returns
  brought back), a delivered transfer's arrivals at its destination; the `stock.send` job sends
  it again while core is down. Running it twice changes nothing. `checkout` sells and delivers in one step, for scripts;
  the payments must come to the total. A shop's delivery day is the next one its zone delivers,
  ordering by 18:00 the day before (`delivery.ts`). A line's `gateBranchId` is its pick list's
  gate, else its product's, else the place itself. `orders.create` takes the app's `clientKey`:
  sent again by the same member, it answers the order it made. Only a store licensed for alcohol
  buys it (`totals.ts`).
- Trips (`api/src/modules/trips`): a vehicle (plate, capacity, usual driver, home warehouse) makes
  trips from a warehouse on a day; a trip's stops are accepted orders in route order, each order
  on one trip. Its load is Σ quantity × the product's grams against the vehicle's capacity.
  `trips.autofill` puts a day's orders on no trip into their zone's trip with the most room, the
  zones and their orders biggest first, opening a trip on a free vehicle (the zone's own first).
  Loading ships every stop through `shipOrder` and refuses (409 `NOT_READY`) while one is not
  picked; a stop is delivered through `deliverOrder`, which stamps it; finishing waits for every
  order on it to leave the road. Planning takes `lockTrips`. A counter pickup refuses an order on
  a trip, a cancelled order leaves its planned trip, and a driver (`retail.trip.drive`) works and
  reads only the trips and orders they drive. A zone names its usual vehicle (`vehicleId`).
- The shop portal (`api/src/modules/portal`, `/portal/v1`): a customer signed in to a connected
  portal reaches the stores their B2B access names, owner or staff alike (`base.ts`). A shop
  orders from its zone's warehouse when that runs the shop portal, else, with no zone warehouse,
  from the first place that does. It sees its catalog (in stock, low under 20 boxes or 20 pieces
  without a pack, or out, by what is free), places `portal` drafts through the order code,
  follows its orders onto their truck (`view.ts` names the branch and the driver through core,
  the driver only with `users:read`), cancels its drafts, reads issued receipts, and its account
  and invoices, what it pays going to the first due first.
- Pick lists (`api/src/modules/fulfilment`): a keeper works the lists of the gates they keep, a
  manager every list; finishing with a short line cuts the order to what was picked, prices it
  again and publishes `retail.order.cut` to the shop and the order's creator. `fulfilment.board`
  feeds the warehouse app's board: orders per step (picking once a list started), gates, and
  alerts for shortages, overdue debt and trips loaded past their vehicle.
- Reps (`api/src/modules/reps`): a member's rep row names the place their orders leave from, their
  zones and, for a brand rep, the suppliers whose goods they sell; `catalog.list` keeps a brand
  rep to those. `reps.today` and `reps.stores` feed the rep app; `me.get` says who is asking.
- Prices (`prices.ts`): a line's unit price is the lowest of the product's shelf price and what
  active price lists give it in the branch now, from its quantity up. The VAT (10%) is inside the
  total. Every amount is in minor units, 1/100 MNT.
- POS (`api/src/modules/pos`, `pos/`): a warehouse's or store's tills sell through the POS hub in
  the place (`pos/AGENTS.md`), offline too. A place has one POS, opened with it (`places.open`
  `withPos`) or from its Tills tab: its cashiers and admins, payment types, gateways, eBarimt and
  checks (`pos.*`); a warehouse's till sells from each product's gate. Whether a place has tills
  is whether it has a POS: `retail_places.pos_enabled` stays, unused. The hub sets up with a
  token and a cashier signs in with
  a till password (`tillCredentials`, the web's only: they hand over a credential). The hub calls
  `/pos-client` with its token: the config (the store's products with shelf prices and price list
  tiers, so it prices as retail does), its revision (a fingerprint of what the config reads), the
  store's free stock, buyers among retail's contacts, QPay invoices through core, and its paid
  orders, each a delivered `pos` order at the store whose goods leave its stock, given back on a
  return; their eBarimt receipts come from the till and are recorded, not issued again. Cash-ups
  (`posCovers`) come from the till; the office can send one back to be counted again.
- eBarimt (`api/src/modules/ebarimt`): with the setting on, a billed sale gets its tax receipt
  from the PosAPI of core's default eBarimt config; a received return replaces it with one for what
  the buyer keeps, and a returned order takes it back. The order's transaction queues the receipt
  and the `ebarimt.send` job; it goes out once that commits, and is recorded in core's register.
- Loyalty (`api/src/modules/loyalty`): a shipped sale earns its customer a point per
  `spendPerPoint` of its total; an accepted one spends its points at `pointValue` each. The balance
  is the sum of `retail_point_moves`. A coupon takes a percent or an amount off within its dates,
  minimum and usage limit; a gift voucher pays once, up to its amount.
- Goods may come in with a lot number and expiry date; core takes goods leaving without one from
  the lots that expire first, and `stock.lots` lists what is left, the first to expire first.
- What is free is core's: on hand less every document's reservations and expired or held lots.
- Goods from suppliers come in on a stock receipt. Retail has no purchase orders or reorder
  rules: their tables (`retail_purchase_orders`, `retail_purchase_order_lines`,
  `retail_purchase_rejections`, `retail_stock_levels`) stay in the schema, unused, as migrations
  only add or alter. So do `retail_branch_regions`, the old map of core's branches, and what core
  keeps now: `retail_products`, `retail_product_categories`, `retail_stock_moves` and
  `retail_stock_reservations`.
- Store visits (`api/src/modules/visits`) plan a merchandiser's visit to a store with a
  checklist: planned, checked in, ticked, done; or missed.
- `dashboard.summary` (`api/src/modules/dashboard`) feeds the dashboard page and the sidebar's
  counts.
- `insights.list` (`api/src/modules/insights`) lists what needs a look: goods selling out within
  a week, lots expiring, stock that stopped selling, a reason behind most returns and overdue
  debt; `insights.dismiss` puts one away for a week. `insights.analytics` feeds the page's
  charts: 28 days of sales by day and hour, ABC classes and days of stock left. The dashboard
  is today's work; the insights page is the analysis.
- `reports.sales` sums billed sales (shipped, or paid at the till) per day, branch, seller and
  product for the sales report.
- `reports.movement` (`api/src/modules/reports`) gives each product's opening, received, out by
  source (POS, delivered orders, other), transfers (transfer orders too), acts and closing for a
  period, in units: opening and closing from core, what moved between from retail's own records
  (`stock/flows.ts`); the page downloads it as a CSV Excel opens.
- `ui/src/modules/home/catalog.ts` lists the strategy's plugins in the order Gem works, the phase
  Gem puts each to work in, and which modules are built.

An erxes plugin for the new core (Postgres). `api/` is the API: Express 5,
oRPC and Drizzle. `ui/` is the Module Federation remote web loads. Read the
`AGENTS.md` in the folder you edit. `api/src/modules/stock` and
`ui/src/modules/stock` are the reference feature: copy their shape for a new one.

<!-- quality:start -->

## Quality

Every erxes repo on the new stack has this section, unchanged. The brackets name the checks that
enforce a rule; `review` marks the part no tool can check. The rewrite keeps every feature and improves the
architecture. Agents write the code and the checks judge it, so a green check lets a change ship
without line-by-line review.

- `vp run check` is the type check: oxfmt, type-aware oxlint on tsrs and knip in about 10 s. Run it after each edit and before each commit; it replaces `tsc`. `vp run fix` formats and autofixes. [vp run check]
- Port what a feature does, not its code. Fix what the old code got wrong instead of carrying it over. [review]
- Use a maintained library when one does the job. Keep dependencies near their latest release and off deprecated APIs. [typescript/no-deprecated, review]
- One way to do each job. Search for the existing helper before writing one, merge the repeats you find, delete what nothing uses. [knip, review]
- Types flow from the database schema to the contract to the UI. Infer them, so each shape is written once. [pnpm check:generated, review]
- API input, output and events are flat rows, as the table stores them: `referenceType` and `referenceId`, never a nested `{ type, id }` object or a `to…Dto` mapper. A value the row lacks comes from the query. [erxes/no-dto-mapper, review]
- Parse outside input with zod and narrow it, so the code needs no `any`, cast or `!`. [typescript/no-explicit-any, typescript/no-unsafe-type-assertion, typescript/no-non-null-assertion]
- Lint and type rules are the spec: when one fires, fix the code. Silencing it is never the fix, whether by a disable comment, `@ts-ignore`, an override, an ignore, a weaker option or a raised limit. A rule that is wrong changes in its own PR. [typescript/ban-ts-comment, review]
- Split a file or function that outgrows its limit by responsibility (router, service, queries). [max-lines, max-lines-per-function, review]
- Finish the work in the change, with no TODO or FIXME left in code. [no-warning-comments]
- Tests call the public interface (HTTP, the typed client, the rendered page) and assert what it does, never source strings or code shapes. [review]
- Every test runs: a skipped test or an empty suite fails the run. A failing test gets its code or its wrong expectation fixed, never loosened or deleted. [vp run test, review]
- Log through the structured logger, with the facts as fields. A caught error is rethrown or logged with its context. [no-console, review]
- Make the long-term change in one go, with no backward-compatibility shim, stopgap or speculative option. [review]
- Docs, PRs and copy are short: plain words, active voice, what it does or the number. [review]

<!-- quality:end -->

## This repo

- `vp run check` runs the escape guard, format, lint, types, React Doctor on `ui/`
  (`doctor.config.jsonc`), knip, the docs guard and `pnpm check:generated`, which
  compares the migrations with the schema. `pnpm exec react-doctor why <file:line>`,
  run in `ui/`, explains a React Doctor hit.
- `pnpm dev` runs core from its published images (`dev/compose.yml`: Postgres on 5434, core
  on 3400, web on 3500), then retail's API and UI, so retail needs no core checkout.
  `dev/setup.sh` writes `dev/.env`, core's keys and `.env` once.
- Other gates: `vp run test` on real Postgres via `DATA_TEST_URL`,
  `pnpm check:rls`, `pnpm build`. `vp run fix` formats and fixes lint.
- Core finds the plugin by these names, so they stay fixed: plugin `retail`,
  remote `retail_ui` exposing `./config` and `./retail`, pages under `/retail/*`.
- Every table, index and constraint starts with `retail_`, and every table has
  `org_id` with forced row-level security, or is listed in `tools/no-org-id.sql`
  with the reason. Core and other plugins share the database. [pnpm check:rls]
- The lint rules are `@erxes/lint`'s preset (`vite.config.ts`). It,
  `tools/test/no-skips.ts` and `tools/check-rls.sql` come from core unchanged, as
  does the quality section above. Change them in core.
- The API reaches core through `@erxes/plugin-sdk` (`api/src/core.ts`), the UI
  through `@erxes/core-contract/client` with the member's session. Neither reads
  `core_*` tables or imports core's app code.
- Members are signed in by core: the UI sends a session token, the API checks it
  with `verifyPluginSession`; another plugin reading for an organisation sends a
  call token, checked with `verifyPluginCall`. The same procedures are REST at `/api/v1` for
  scripts, which get the token from core with an API key; `/api/openapi/member.json`
  documents them (`pluginOpenApi`), and core's Settings › Developer › API reference
  shows it. The assistant finds and calls those member routes as the member, with no
  step in between, so check the member's permission in every procedure. One that takes
  or returns a credential is never offered. Give a read `method: 'GET'`: after any other
  call web reads the page's data again. Routes for employees in the plugin's own app, customers or a portal's server get
  their own document with that `audience`, listed in the manifest's `api.docs`. Renaming a procedure breaks those scripts. A caller outside erxes (a webhook) reaches a path
  the manifest's `publicPaths` lists through core, which names the organisation:
  check it with `verifyPublicCall` (`@erxes/plugin-sdk`'s overview has the route).
- Skills in `.agents/skills/`: `endpoint` for a procedure, `schema-change` for a
  table or column, `ui-patterns` for any page (lists, filters, forms, record
  details look like core's), `verify` before calling a change done.
- What core promises plugins, and what counts as a breaking change, is core's
  `plugin-contract` skill (erxes repo, branch `postgre`).
