# Retail

Жижиглэн худалдаа: бараа, нөөц, касс, үнэ, урамшуулал, анализ

erxes Retail, first built for gem.mn (beverages), from the erxes Retail product strategy
(Phase 1 MVP). Retail keeps only what no other erxes backend does; the rest it reads or opens:

- Products and categories are core's (`products`). Branches are core's units.
- Stock is retail's: stock documents (receipt, issue, transfer, write-off act, count) and the
  ledger of posted moves (`api/src/modules/stock`). A posted document queues `stock.sync`, which
  sets core's product stock (`inventories:write`) to the ledger's totals.
- Sales' POS orders and deals move stock (`api/src/modules/stock/pos.ts`, `deals.ts`): retail
  subscribes to their events (`api/src/events.ts`), reads the record from sales and `settle`s
  (`referenced.ts`): what the record has taken so far, by its `referenceType` and `referenceId`,
  is brought to what it wants now, an issue for more and a receipt for what comes back. A paid
  order and a won deal (a sales rep's order) take their goods; a return, a deal leaving won or
  deleted, put them back. Events may repeat or come out of order and change nothing twice.
- Goods may come in with a lot number and expiry date; goods leaving without one take the lots
  that expire first (`posting.ts`), and `stock.lots` lists what is left, the first to expire
  first.
- Purchase orders are retail's (`api/src/modules/purchases`): a draft to a supplier (core's
  company) is sent, then each delivery posts a stock receipt at its landed cost, the extra cost
  (transport, customs) shared by value, until all of it has arrived.
- An open deal holds its goods (`api/src/modules/stock/reservations.ts`) until it is won (then
  they leave), lost, archived or deleted; what is free is on hand less what is held.
- Reorder rules (`api/src/modules/replenishment`) give a product a minimum and a maximum per
  branch. Once what is free and on order falls below the minimum, `stockLevels.reorder` drafts
  a purchase order per supplier and branch up to the maximum, at the average cost.
- Store visits (`api/src/modules/visits`) plan a merchandiser's visit to a store (core's
  company) with a checklist: planned, checked in, ticked, done; or missed.
- `dashboard.summary` (`api/src/modules/dashboard`) feeds the dashboard page and the sidebar's
  counts.
- Selling (POS, cash-ups, eBarimt), price plans and loyalty are sales'. Retail reads them with
  `pluginReads` and links to sales' pages; it never copies them.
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
