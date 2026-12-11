# Retail

Жижиглэн худалдаа: бараа, нөөц, касс, үнэ, урамшуулал, анализ

erxes Retail, first built for gem.mn (beverages), from the erxes Retail product strategy
(Phase 1 MVP). Retail owns what Gem sells with, each module with its own tables and logic, as
sales and core have theirs; branches stay core's units.

- Products and categories (`api/src/modules/products`). erxes-ui's product pickers read them
  through `ui/src/modules/products/productQueries.ts`.
- Customers and companies (`api/src/modules/contacts`): suppliers, stores and buyers. erxes-ui's
  contact pickers read them through `ui/src/modules/contacts/contactQueries.ts`. Purchase orders,
  reorder rules, store visits, B2B stores and orders check the company or customer exists.
- Stock is retail's: stock documents (receipt, issue, transfer, write-off act, count) and the
  ledger of posted moves (`api/src/modules/stock`). Balances come from the ledger.
- Orders (`api/src/modules/selling`): a till sale (`pos`) or a sales rep's order at a store
  (`rep`). A draft holds its goods (`reservations.ts`); confirmed and paid take them;
  returned and cancelled give them back. `syncOrder` (`sync.ts`) brings the stock and points an
  order holds to what its status wants, through `settle` (`referenced.ts`): what the order has
  taken so far, by its `referenceType` (`retail.pos_order`, `retail.rep_order`) and
  `referenceId`, is brought to what it wants now. Running it twice changes nothing. `checkout`
  rings up and pays a till sale in one step; the payments must come to the total.
- Prices (`prices.ts`): a line's unit price is the lowest of the product's shelf price and what
  active price lists give it in the branch now, from its quantity up. The VAT (10%) is inside the
  total.
- eBarimt (`api/src/modules/ebarimt`): with the setting on, a paid order gets its tax receipt from
  the PosAPI of core's default eBarimt config; a received return replaces it with one for what the
  buyer keeps, and a returned order takes it back. The order's transaction queues the receipt and
  the `ebarimt.send` job; it goes out once that commits, and is recorded in core's register.
- Loyalty (`api/src/modules/loyalty`): a paid order earns its customer a point per
  `spendPerPoint` of its total and may spend points at `pointValue` each; the balance is the sum
  of `retail_point_moves`. A coupon takes a percent or an amount off within its dates, minimum and
  usage limit; a gift voucher pays once, up to its amount.
- Goods may come in with a lot number and expiry date; goods leaving without one take the lots
  that expire first (`posting.ts`), and `stock.lots` lists what is left, the first to expire
  first.
- Purchase orders are retail's (`api/src/modules/purchases`): a draft to a supplier is sent,
  then each delivery posts a stock receipt at its landed cost, the extra cost (transport,
  customs) shared by value, until all of it has arrived. Goods turned away at the door (damaged,
  expired, wrong item) count on the line with the reason and are never stocked; the order waits
  for them until it is closed with what arrived.
- What is free is on hand less what draft orders hold.
- Reorder rules (`api/src/modules/replenishment`) give a product a minimum and a maximum per
  branch. Once what is free and on order falls below the minimum, `stockLevels.reorder` drafts
  a purchase order per supplier and branch up to the maximum, at the average cost.
- Store visits (`api/src/modules/visits`) plan a merchandiser's visit to a store with a
  checklist: planned, checked in, ticked, done; or missed.
- `dashboard.summary` (`api/src/modules/dashboard`) feeds the dashboard page and the sidebar's
  counts.
- `insights.list` (`api/src/modules/insights`) lists what needs a look: goods selling out within
  a week, lots expiring, stock that stopped selling, a reason behind most returns and overdue
  debt; `insights.dismiss` puts one away for a week. `insights.analytics` feeds the page's
  charts: 28 days of sales by day and hour, ABC classes and days of stock left. The dashboard
  is today's work; the insights page is the analysis.
- `reports.sales` sums paid orders per day, branch, cashier and product for the sales report.
- `reports.movement` (`api/src/modules/reports`) gives each product's opening, received, out by
  source (POS, rep orders, other), transfers, acts and closing for a period, from the ledger; the
  page downloads it as a CSV Excel opens.
- `ui/src/modules/home/catalog.ts` lists the strategy's 17 plugins in the order Gem works, the phase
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
  `dev/setup.sh` writes `dev/.env`, `dev/secrets` and `.env` once.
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
