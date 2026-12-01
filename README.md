# Parang Ops — Raw Ingredients Module

Full-stack prototype for the "Raw Ingredients" page of the Parang Ops
inventory dashboard.

- **Frontend:** React 18 + TypeScript + Tailwind CSS (Vite)
- **Backend:** Node.js + Express + TypeScript
- **Database:** PostgreSQL via Prisma ORM

## Structure

```
parang-ops/
├── backend/
│   ├── prisma/
│   │   └── schema.prisma        # RawIngredient, Menu, MenuIngredient,
│   │                             # PreparationLog, PreparationLogIngredient,
│   │                             # Transaction, TransactionIngredient,
│   │                             # Purchase, PurchaseItem, PackedStock
│   ├── src/
│   │   ├── controllers/
│   │   │   ├── ingredientController.ts  # + taxonomy / stock-status overview / PIN-gated reset
│   │   │   ├── purchaseController.ts    # Stock Purchase: New Purchase + Unplanned Purchase
│   │   │   ├── packedStockController.ts # Repacked Stock
│   │   │   ├── preparedIngredientController.ts  # the PreparedIngredient pool + card metadata
│   │   │   ├── menuController.ts
│   │   │   ├── prepLogController.ts
│   │   │   ├── transactionController.ts
│   │   │   ├── analyticsController.ts   # Stage B: summary/chart/payment-conversion
│   │   │   ├── posController.ts         # Stage C: mock live sync + manual reconciliation
│   │   │   ├── staffController.ts       # Team Parang roster
│   │   │   └── attendanceController.ts  # check-in/out, immutable log, today's status
│   │   ├── routes/
│   │   │   ├── ingredientRoutes.ts
│   │   │   ├── purchaseRoutes.ts
│   │   │   ├── packedStockRoutes.ts
│   │   │   ├── preparedIngredientRoutes.ts
│   │   │   ├── menuRoutes.ts
│   │   │   ├── prepLogRoutes.ts
│   │   │   ├── transactionRoutes.ts   # GET + POST only, no PUT/DELETE
│   │   │   ├── analyticsRoutes.ts
│   │   │   ├── posRoutes.ts
│   │   │   ├── staffRoutes.ts
│   │   │   └── attendanceRoutes.ts    # /logs is GET only, immutable registry
│   │   ├── utils/
│   │   │   ├── stockStatus.ts       # derives IN_STOCK / LOW_STOCK / EXPIRED + IN/OUT binary badge
│   │   │   ├── rawIngredientStock.ts # applyPurchase (now batch-aware) / applyAdjustment
│   │   │   ├── packedStockCode.ts   # "BKU-KOP-001"-style cosmetic id generator
│   │   │   ├── recipeCost.ts        # unit-cost formulas for both pools (raw + prepared)
│   │   │   ├── prepLogStock.ts      # Deduction Rule (raw) + Yield Conversion Rule (prepared)
│   │   │   ├── transactionStock.ts  # deducts stock through either pool per recipe row
│   │   │   ├── orderId.ts           # "#ORD-YYYYMMDD-NNNN" id generator
│   │   │   ├── analyticsPeriod.ts   # Daily/Weekly/Monthly → concrete date ranges
│   │   │   ├── posTransactionFactory.ts # materializes a Transaction from a POS order
│   │   │   ├── sseHub.ts            # tiny Server-Sent Events pub/sub
│   │   │   └── attendance.ts        # shift classification + on-time/late compliance
│   │   ├── app.ts
│   │   ├── server.ts
│   │   └── prismaClient.ts
│   ├── .env.example
│   ├── package.json
│   └── tsconfig.json
└── frontend/
    ├── src/
    │   ├── api/
    │   │   ├── ingredients.ts   # fetch/create/delete calls + taxonomy/stock-status/reset
    │   │   ├── purchases.ts     # New Purchase + Unplanned Purchase
    │   │   ├── packedStock.ts   # Repacked Stock
    │   │   ├── preparedIngredients.ts # fetch/create calls for the prepared pool
    │   │   ├── menus.ts         # fetch/create/update/delete calls
    │   │   ├── prepLogs.ts      # fetch/create/update/delete calls
    │   │   ├── transactions.ts # fetch/create calls (create-only)
    │   │   ├── analytics.ts    # summary/chart/payment-conversion calls
    │   │   ├── pos.ts          # Stage C: simulate order / manual sync / mock order list
    │   │   ├── staff.ts        # fetch/create calls (create-only)
    │   │   └── attendance.ts   # logs / today-status / check-in / check-out
    │   ├── components/
    │   │   ├── charts/
    │   │   │   ├── chartColors.ts
    │   │   │   ├── SimpleAreaChart.tsx        # Overall Sales trend
    │   │   │   ├── SimpleDonutChart.tsx       # Net Income / COGS Ratio breakdowns
    │   │   │   ├── SimpleBarChart.tsx         # AOV distribution / Orders by session
    │   │   │   └── SimpleHorizontalBarChart.tsx # Payment Conversion
    │   │   ├── Sidebar.tsx          # Pattern A: Inventory/Database are pure toggles
    │   │   ├── MetricCard.tsx       # the 4 clickable Sales Log dashboard cards
    │   │   ├── MockPosPanel.tsx     # Stage C testing harness UI
    │   │   ├── NewStaffModal.tsx    # "Add New Staff" modal
    │   │   ├── StaffCard.tsx
    │   │   ├── StaffDetailModal.tsx
    │   │   ├── StaffFilterPanel.tsx
    │   │   ├── CheckInOutModal.tsx  # shared Staff Verification modal
    │   │   ├── TodayStatusCard.tsx
    │   │   ├── AttendanceFilterPanel.tsx
    │   │   ├── IngredientCard.tsx
    │   │   ├── NewIngredientModal.tsx  # "Add New Stock" — Category/Sub-Category dropdowns, Supplier/Contact
    │   │   ├── NewPurchaseModal.tsx    # "New Purchase" — multi-item, existing ingredients
    │   │   ├── UnplannedPurchaseModal.tsx # multi-item, can create ingredients inline
    │   │   ├── Combobox.tsx            # type-ahead picker (Supplier/Item/Purchased By)
    │   │   ├── PurchaseFilterPanel.tsx # Stock Purchase's own Filter panel
    │   │   ├── RepackedStockCard.tsx
    │   │   ├── NewPackedStockModal.tsx
    │   │   ├── StockStatusModal.tsx    # Available vs Critical Depletion overview
    │   │   ├── ResetPinModal.tsx       # CEO-PIN-gated Stock List "Reset"
    │   │   ├── FilterPanel.tsx
    │   │   ├── IngredientDetailModal.tsx
    │   │   ├── StatusBadge.tsx         # also exports InStockBadge (binary IN/OUT variant)
    │   │   ├── MenuCard.tsx
    │   │   ├── NewRecipeModal.tsx      # "Create New Recipe" builder modal
    │   │   ├── MenuDetailModal.tsx
    │   │   ├── NewPrepLogModal.tsx     # "Add New Preparation Log" modal (also powers "Add Amount")
    │   │   ├── PrepLogDetailModal.tsx  # unused by the current page, kept for reference
    │   │   ├── PrepStockCard.tsx       # the merged page's card grid item
    │   │   ├── PrepStockDetailModal.tsx
    │   │   ├── EditPrepStockModal.tsx  # metadata-only edit (never touches stock)
    │   │   └── AddManualTransactionModal.tsx  # "Add Manual Transaction" modal
    │   ├── pages/
    │   │   ├── SalesLog.tsx            # dashboard (Stage B) + audit table (Stage A)
    │   │   ├── RawIngredients.tsx      # Database page shell: Stock List / Stock Purchase / Repacked Stock tabs
    │   │   ├── RecipeManagement.tsx    # route kept but no longer linked from the sidebar — see README section below
    │   │   ├── PreparationLog.tsx      # merged Preparation Log + Prep Stock card grid
    │   │   └── TeamAttendance.tsx      # Team Parang roster + Attendance History tabs
    │   ├── types/
    │   │   ├── ingredient.ts   # + stockCategory/supplier/supplierContact, IngredientTaxonomy
    │   │   ├── purchase.ts     # Purchase/PurchaseItem + New/Unplanned Purchase forms
    │   │   ├── packedStock.ts  # Repacked Stock
    │   │   ├── preparedIngredient.ts
    │   │   ├── menu.ts
    │   │   ├── prepLog.ts
    │   │   ├── transaction.ts
    │   │   ├── analytics.ts
    │   │   ├── pos.ts
    │   │   ├── staff.ts
    │   │   ├── attendance.ts
    │   │   └── navigation.ts        # shared DatabaseTab union (all sidebar pages)
    │   ├── utils/
    │   │   └── stockTier.ts         # In/Low/Out of Stock, quantity-only (Stock Purchase cards)
    │   ├── App.tsx                  # holds which page is active
    │   ├── main.tsx
    │   └── index.css
    ├── index.html
    ├── package.json
    ├── tailwind.config.js
    ├── postcss.config.js
    ├── tsconfig.json
    └── vite.config.ts
```

## Setup

### 1. Database + Backend

```bash
cd backend
cp .env.example .env       # edit DATABASE_URL to match your Postgres instance
npm install
npx prisma migrate dev --name init
npm run dev                # runs on http://localhost:4000
```

### 2. Frontend

```bash
cd frontend
npm install
npm run dev                # runs on http://localhost:5173
```

The Vite dev server proxies `/api/*` requests to `http://localhost:4000`,
so no CORS configuration is needed in development.

## Notes on the design decisions

- **Sidebar (Pattern A):** "Inventory" and "Database" are pure
  expand/collapse toggles with no dedicated page — clicking them only
  reveals their children (Database, then Raw Ingredients / Recipe
  Management). Only leaf items navigate.
- **Stock status is server-derived**, not stored ad hoc — `stockStatus.ts`
  computes `IN_STOCK` / `LOW_STOCK` / `EXPIRED` from quantity and
  expiry date on every create/update, so the frontend never has to
  duplicate that logic.
- **New Ingredient modal** captures: ingredient name, brand, weight/
  quantity + unit, price, date purchased, purchased by, and expiry
  date. "Last Update" is intentionally not a form field — it's set
  automatically server-side (`updatedAt`) whenever the record changes.
- **Recipe Management** is the second tab on this same page shell.
  Each menu's ingredients are picked from the live Raw Ingredients
  list; "Type" (RAW/PREP) is read-only and auto-filled from the
  selected ingredient. Per-ingredient cost is derived as
  `hargaBeli / stok * quantityUsed` — an approximation, since the
  data model tracks current stock rather than the original purchase
  batch quantity separately.
- **Profitability Analysis** (Total COGS, Margin, Cost %) is computed
  both live in the modal (for instant feedback while editing) and
  authoritatively server-side on save (`recipeCost.ts`), then
  snapshotted onto the `Menu` row and each `MenuIngredient` row so a
  menu's historical cost doesn't silently drift if an ingredient's
  price changes later.
- **Recipe Management summary bar** (Total Menu, Avg Selling Price,
  Avg COGS, Avg Margin) is computed over the full filtered result set
  server-side via `prisma.menu.aggregate`, not just the current page.
- **Sidebar structure** was updated to match the Preparation Log
  reference screenshot: the "Raw Ingredients" leaf is now labeled
  **"Inventory Log"** (internal route/tab key is unchanged —
  `raw-ingredients` — this is a display-only rename), and
  **"Preparation Log" was moved** from a top-level item to a leaf
  directly under "Inventory", as a sibling of the "Database" toggle
  rather than nested inside it.
- **Preparation Log has a real inventory side-effect**, since it
  records actual production, not just a note: saving a log decrements
  each input ingredient's stock by the quantity consumed, and — if
  `outputProductName` matches an existing RawIngredient by name
  (case-insensitive) — increments that ingredient's stock by the
  total output quantity. Editing a log reverses its old effect before
  applying the new one; deleting a log reverses it entirely. See
  `backend/src/utils/prepLogStock.ts`. This was an assumption made
  without explicit confirmation — if prep logs should instead be
  purely informational with no stock mutation, that utility is the
  only place to change.
- **Prep log Category** is a free-form string, not a fixed enum — the
  modal offers previously-used categories (via
  `GET /api/prep-logs/categories`, a distinct query) plus an "add new
  category" option, rather than a fixed managed list.
- **"Lihat Semua Riwayat"** toggles the Recent Logs table from a
  3-row recent view into a fully paginated history view using the
  same endpoint with a larger page size, rather than a separate page.

## Sales Log — Stage A (of a 3-stage build)

Per the staged plan: Stage A is the data model, the Add Manual
Transaction modal, and the Recent Sales Logs audit table. The
dashboard metric cards, chart-toggle states, time granularity
(Daily/Weekly/Monthly), and the standalone Payment Conversion chart
are **Stage B**; the mock live-sync engine, "Simulate Incoming
Order", and Manual Sync reconciliation are **Stage C**. The Sales Log
page includes a visible in-app notice saying so, so it's never
ambiguous what's wired up yet.

- **`Menu` is the single source of truth** for every transaction.
  "Select Product" in the modal picks a `Menu` row; saving a
  transaction deducts that menu's saved recipe (`MenuIngredient`
  rows) from `RawIngredient` stock via
  `backend/src/utils/transactionStock.ts`, and records
  `cogsAmount = menu.totalCogs * quantity`. There's no separate
  product catalog.
- **Transactions are a create-only, unalterable audit log** — there's
  intentionally no PUT or DELETE route (`transactionRoutes.ts`),
  matching the "transparent, unalterable log for daily store
  verification" requirement. Every other resource in this app
  supports edit/delete; this one doesn't, by design.
- **Only `category = SALE` carries real revenue.** Calibration,
  Internal Consumption, and Waste always record `revenueAmount = 0`
  server-side regardless of what's sent, but still consume
  ingredients and record `cogsAmount` — so COGS ratio and loss
  reporting (Stage B) stay accurate even without a sale.
- **Payment Method field**: the reference screenshot's modal doesn't
  show a payment method input, but the spec requires "registering the
  selected payment method" for Manual Sales Backup specifically (it's
  also needed to drive the Payment Conversion chart in Stage B). I
  added a Payment Method dropdown that only appears when Transaction
  Category = "Manual Sales Backup" — the other three categories never
  show or store one.
- **Price (Rp) field** is only editable for Manual Sales Backup
  (defaults to `menu.sellingPrice * quantity`, overridable for e.g. a
  bulk discount); for the other three categories it's disabled and
  forced to 0, since the spec requires their revenue to always be
  Rp 0 regardless of input.
- **"LOW INGREDIENT" table badge**: the reference screenshot shows one
  row with a `LOW INGREDIENT` status instead of `STOK REDUCED`. This
  is derived, not manually set — `transactionStock.ts` returns whether
  any ingredient consumed by the transaction dropped to `LOW_STOCK` or
  `EXPIRED`, and the Recent Sales Logs table overrides the `SALE`
  category's badge to the amber "LOW INGREDIENT" variant when that's
  true. Calibration/Internal/Waste keep their fixed badge regardless.
- **Order IDs** (`#ORD-YYYYMMDD-NNNN`) are generated server-side from
  a per-day sequence count — cosmetic/human-readable only; `id`
  remains the real primary key.
- The schema already includes `source` (`MANUAL` / `POS_WEBHOOK` /
  `POS_MANUAL_SYNC`) and a nullable unique `externalInvoiceId` on
  `Transaction`, even though only `MANUAL` is used in Stage A — this
  was added now so Stage C's webhook/reconciliation logic can slot in
  without another migration.

## Sales Log — Stage B (of a 3-stage build)

Stage B wires up the dashboard: the 4 clickable metric cards, the
Daily/Weekly/Monthly toggle, the 5 chart states, and the standalone
Payment Conversion breakdown. Stage C (mock live-sync, "Simulate
Incoming Order", Manual Sync reconciliation) is still a visible but
disabled placeholder on the page.

- **Two schema additions were needed** to make the breakdowns
  possible, since they didn't exist before Stage B:
  - `Menu.segment` (`ESPRESSO_BASED` / `NON_COFFEE` / `PASTRY_FOOD`) —
    set per menu item in the Recipe Management "New Recipe" modal —
    drives the New Net Income donut breakdown.
  - `RawIngredient.costGroup` (`COFFEE_DAIRY` / `SYRUPS_INGREDIENTS`) —
    set per ingredient in the New Ingredient modal — drives two of the
    three COGS Ratio donut slices.
  - A new `TransactionIngredient` snapshot table (mirroring
    `MenuIngredient`'s pattern) records each ingredient's *live* cost
    contribution at the moment a transaction is saved. This replaced
    Stage A's `cogsAmount = menu.totalCogs * quantity` (a
    recipe-creation-time snapshot that could go stale) with a more
    accurate live-priced calculation, and is what makes the COGS Ratio
    breakdown possible without re-deriving from a menu that may have
    since changed.
- **One endpoint per chart state**, not one per metric card:
  `GET /api/analytics/chart?view=<view>&period=<period>` returns
  whichever shape the currently-active view needs. `view` is one of
  `overall_sales` (the default), `net_income_breakdown`,
  `aov_distribution`, `orders_by_session`, `cogs_breakdown`. Clicking a
  metric card sets `view` to that card's breakdown; clicking the same
  card again reverts to `overall_sales` — a natural "toggle" reading
  of the spec's wording.
- **Daily/Weekly/Monthly always scopes the date range**, not just the
  default Overall Sales chart. Whichever view is active — a donut, a
  distribution bar, the session chart — is recomputed over the
  selected period's data. Monthly is implemented as a rolling 30-day
  window (not calendar-month), so it's always a full, comparable
  slice regardless of what day it is.
- **AOV / ticket-size distribution treats each `SALE` transaction as
  one "ticket."** The current data model doesn't yet group multiple
  line items under one customer order — that's part of what Stage C's
  real POS orders will add. This is a reasonable approximation until
  then.
- **COGS Ratio status thresholds** (for the metric card's
  HEALTHY/WARNING/CRITICAL label): ≤30% healthy, 30–40% warning,
  >40% critical. These are reasonable defaults, not something from the
  spec — worth adjusting if the actual business has a different target
  ratio.
- **Order-session buckets** (Morning/Lunch & Afternoon/Golden
  Hours/Night) cover 07:00–23:00 per the spec; any transaction outside
  that window (a very early/late manual entry) falls back into the
  Night bucket rather than being silently dropped from the chart.
- **All 4 chart types were hand-built in plain SVG/HTML**
  (`components/charts/`) rather than pulling in a charting library —
  keeps the app dependency-light and guarantees the build won't break
  on an unpinned/untested package version.

## Inventory Engine Adjustment — Dual-Source Framework

This was a real architectural correction, not an additive feature.
Previously, a Prep Log's output was credited back to `RawIngredient`
by *fuzzy-matching its name* against an existing raw ingredient — not
a real second stock pool. This adjustment replaces that with the
model actually described: raw purchases and prepared (Prep Log)
outputs are now two genuinely separate pools that a recipe can draw
from simultaneously, and a sale reaches all the way through.

- **New `PreparedIngredient` model** — the second pool. Uses
  **perpetual weighted-average costing**: `totalCostBasis` (Rp) is the
  value of raw-ingredient cost currently embodied in `stok`. A Prep
  Log batch adds (raw cost consumed) to both `stok` and
  `totalCostBasis`; anything that consumes it (a sale, waste, etc.)
  removes stock and a proportional share of cost basis, keeping
  `unitCost = totalCostBasis / stok` stable between batches. This is
  what lets a prepared ingredient have a real, current unit cost
  without ever having been "purchased."
- **The Deduction Rule** (raw inputs decrement on save) was already
  correct and is unchanged — `prepLogStock.ts`'s
  `applyPrepLogInputEffect` is the old logic, renamed for clarity.
- **The Yield Conversion Rule** is implemented as `PreparedIngredient.yieldRatio`
  — a reference default (e.g. 1.0 for a 1:1 syrup, 0.85 for cold brew
  concentrate) shown in the Prep Log modal and used to *suggest* a
  starting Total Output Quantity (based on the first/base input row's
  quantity), but the actual number saved is still whatever the person
  measures — real batch yield varies, so the ratio is guidance, not an
  enforced formula.
- **Recipe Management now has a dual-source ingredient picker**: one
  dropdown, grouped into "Raw Ingredients" and "Prep Log Outputs" —
  `MenuIngredient` carries a `sourceType` plus two nullable FKs
  (`rawIngredientId` / `preparedIngredientId`, exactly one populated),
  since Prisma doesn't support true polymorphic relations.
- **The sales deduction chain now genuinely reaches through prepared
  ingredients.** `transactionStock.ts`'s `applyTransactionEffect`
  walks a menu's recipe and branches per row: a `RAW` row decrements
  `RawIngredient.stok` directly (as before); a `PREPARED` row
  decrements the linked `PreparedIngredient`'s `stok` *and* debits a
  proportional share of its `totalCostBasis` — so "back-of-house
  yields, active batch counts, and base raw materials stay
  synchronized with sales" is real, not just a raw-ingredient-only
  approximation. `TransactionIngredient` (the COGS Ratio breakdown's
  data source) got the same dual-FK/`sourceType` treatment, so nothing
  downstream (the COGS Ratio donut, the "LOW INGREDIENT" table badge)
  needed to change — a prepared ingredient dropping low surfaces the
  same way a raw one does.
- **New "Prep Stock" page** (a third tab alongside Inventory Log and
  Recipe Management) makes the pool visible: stock, weighted-average
  unit cost, and yield ratio per prepared ingredient. It's
  intentionally **read-only** — a `PreparedIngredient` is only
  meaningfully created alongside its first Prep Log batch (via that
  modal's "+ Create new prepared ingredient..." option), since it
  starts at zero stock/cost until a batch is actually logged.
- **Reversal (editing/deleting a Prep Log or a Menu)** still clamps
  stock and cost basis at 0 rather than modeling a full ledger — same
  limitation already accepted elsewhere in this app's reversal logic,
  now applying to two pools instead of one.

## Preparation Log / Prep Stock Merge

The standalone "Prep Stock" page (and its sidebar entry, and the
3rd tab it added to Inventory Log / Recipe Management) is gone.
Preparation Log is now a single card-grid page — the cards *are* prep
stock, and "+ New Prep Log" is how a card is created or topped up.

- **`PreparedIngredient` became the card entity.** It gained
  `category`, `assignedStaff`, and `lastLoggedAt` — a live snapshot of
  its *most recent* Prep Log batch, re-synced by the backend every
  time a batch is logged against it (`prepLogController.ts`). This is
  what makes "all the information on the card is derived from the New
  Prep Log popup" literally true, without the frontend needing to
  join against log history on every page load.
- **New 4-tier stock health** (`PrepStockHealth`: Healthy / Monitoring
  / Low Stock / Critical) replaces the plain 3-tier `StockStatus` for
  this pool specifically, matching the reference cards. Thresholds are
  relative to each card's own low-stock trigger: ≤0.5× critical, ≤1×
  low stock, ≤2× monitoring, above that healthy (or expired → critical
  regardless of quantity). These multipliers are a reasonable default,
  not something the reference specified numerically — worth tuning
  once there's real usage data.
- **"Add low stock trigger"** — `lowStockThreshold` already existed on
  `PreparedIngredient` from the dual-source adjustment; this just
  exposes it as an editable field (`EditPrepStockModal`) and uses it
  to drive the 4-tier health above.
- **Edit vs. Add Amount are deliberately separate actions.** Edit
  (`EditPrepStockModal`) only touches metadata — category, low-stock
  trigger, yield ratio, cost group, image — and never `stok` or
  `totalCostBasis` directly, so stock always stays traceable to a real
  Prep Log batch. "Add Amount" reuses the existing New Prep Log modal
  (via a new `presetPreparedIngredientId` prop that pre-selects the
  output), which already has full input-ingredient deduction and
  yield-crediting logic — so topping up a card runs through the exact
  same Deduction Rule / Yield Conversion Rule machinery as creating
  a brand new one, rather than a shortcut that could desync stock from
  cost basis.
- **Delete removes the card and cascades its log history**
  (`onDelete: Cascade` from `PreparationLog` → `PreparedIngredient`)
  but is blocked with a friendly message if the ingredient is used in
  a `Menu` recipe or has past `Transaction` history — those relations
  stayed `Restrict`, so deleting a prep stock card can't silently
  corrupt a recipe or a sales record. Deleting does **not** reverse the
  raw-ingredient stock its logs already consumed — that consumption
  already happened in reality; only the record of it is removed.
- **Icons are category-based, not item-specific.** The reference
  design uses different icons for two different "Toppings" cards,
  which isn't a reproducible rule — `PrepStockCard.tsx` maps by
  category keyword instead (Beverage Base → coffee, Syrups → flask,
  Toppings → ice cream, Milk → droplet, fallback → beaker), which is
  at least consistent card to card.
- **No search bar on this page** — the reference screenshot doesn't
  show one, just the card grid and pagination, so this page matches
  that exactly (unlike Team Parang or Sales Log, which do have search).

## Sales Log — Stage C (of a 3-stage build)

Stage C is a simulated Majoo POS integration — there are no real POS
credentials to connect to yet, so this stands in for both halves of
the spec's sync model in a way that's meant to be swapped for the
real thing later without changing anything downstream.

- **`MockPosOrder`** is a new model representing "the Majoo POS
  system's own transaction record" — deliberately *not* linked to our
  `Transaction` table by anything other than `invoiceNumber`, since a
  real external POS wouldn't share our foreign keys either. Every
  simulated order gets one of these row regardless of what happens
  next.
- **"Simulate Incoming Order"** (in the new "Simulated POS Orders"
  panel) creates a `MockPosOrder` for a random menu item, then
  simulates whether its webhook actually reached us live: ~75% of the
  time it's processed immediately into a real `Transaction`
  (`source = POS_WEBHOOK`) — mirroring "Syncing Live." The rest of the
  time it's left sitting in `MockPosOrder` only, un-recovered — mirroring
  a dropped/delayed webhook. A second button, **"Simulate Delayed
  Order,"** forces that outcome deterministically, so the dedup/manual-sync
  flow can be tested on demand instead of waiting on chance.
- **"Manual Sync"** (now functional in the header) walks every
  `MockPosOrder` recorded today — standing in for "querying the Majoo
  REST API for the entire day's transaction history" — and for each
  one, checks whether a `Transaction` with a matching
  `externalInvoiceId` already exists. Matches are safely skipped
  (already synced live); anything missing is injected
  (`source = POS_MANUAL_SYNC`), deducting stock and correcting the
  dashboard immediately. This is a literal dedup-by-invoice-number
  check, exactly as described.
- **Real-time updates use Server-Sent Events** (`GET /api/pos/stream`,
  `utils/sseHub.ts`), not polling — a live webhook or a manual sync
  broadcasts a `pos-update` event to every open Sales Log page, which
  refreshes Recent Sales Logs and the dashboard within seconds with no
  page refresh, matching the spec's wording directly. This uses the
  browser's native `EventSource` API, so no new frontend dependency
  was needed either.
- **Swapping in the real Majoo API later** should mean replacing
  `simulateIncomingOrder`'s random-menu-picking with an actual webhook
  receiver endpoint (reusing `createSaleTransactionFromPos` as-is,
  since it already takes exactly the shape a real Majoo payload would
  map to), and replacing `manualSync`'s `MockPosOrder` query with a
  real call to the Majoo REST API — the dedup logic, stock deduction,
  and SSE broadcast underneath don't need to change.

## Team & Attendance

Two reference screenshots disagreed with each other and with the
written spec: `Team___Presence.png` uses "Team & Presence"/"Presence
History" naming and role badges (OWNER/BARISTA/CASHIER), while the
written spec and the other 4 screenshots consistently say "Team &
Attendance"/"Attendance History" with Employment Type badges. Built
to the spec text + majority screenshots; treated `Team___Presence.png`
as a superseded earlier draft.

- **PIN field added to "Add New Staff."** The reference screenshot for
  that modal doesn't include one, but check-in/out requires a PIN to
  verify identity — without it that flow can't function. Added a
  "Set 4-Digit Security PIN" field. **PIN storage is intentionally
  simple** for this prototype: stored as a plain string, never
  returned in any API response, but not hashed — there's no
  auth/hashing infrastructure anywhere else in this app either. Worth
  hashing (e.g. bcrypt) before this ever handles real staff PINs.
- **Staff and Attendance Logs are both create-only** — no PUT/DELETE
  routes exist for either. For Staff, the spec only describes adding
  and viewing (a detail overlay, not an edit form). For AttendanceLog
  it's explicit: "an immutable registry."
- **Shift classification and on-time/late compliance are personalized
  per staff member**, not evaluated against a single global shift
  schedule. At check-in, the system looks up the staff member's own
  Flexible Schedule entry for that day of week; if one exists, its
  start time is (a) snapped to the nearest of the 4 canonical shift
  windows (Morning 06:00/Mid 1 09:00/Mid 2 12:00/Night 15:00) to label
  the shift, and (b) compared against the actual clock-in time with a
  20-minute grace period to compute on-time/late. If no schedule entry
  exists for that day (an ad-hoc shift), lateness can't be measured,
  so the session defaults to on-time and the shift is classified
  directly from the actual clock-in time instead. See
  `backend/src/utils/attendance.ts`.
- **"Today's Status" is cafe-wide, not per-user** — there's no login
  system anywhere in this app, so "Active Session" means *any* staff
  member currently has an open (not-yet-checked-out) session, not "the
  current user's" session. If multiple staff are clocked in
  simultaneously, the card shows whichever session started most
  recently.
- **Filters panel covers shift + compliance status** on Attendance
  Logs; the spec also mentions "anomaly flags" as something to filter
  by, but no anomaly-detection logic is defined anywhere else in the
  spec, so that filter wasn't implemented — nothing to detect yet.
- **Attendance search is strictly date-based** (`DD/MM/YYYY`), exactly
  as specified — a query that doesn't match that exact shape is
  silently ignored rather than erroring, so partial typing doesn't
  break the table mid-keystroke.
- **Team Parang roster search/filter is name + category-based**
  instead (full name or nickname, employment type, position, and
  which day a schedule covers) — a separate, simpler model from the
  strict-date search on the Attendance History tab, matching each
  tab's own spec description.

## Raw Ingredient Hardening — Cost Traceability & Gated Stock Mutations

Four consistency fixes, all extending patterns already established
elsewhere in the app rather than introducing new ones.

- **`PreparationLogIngredient.costAtUse`** — a per-input cost snapshot
  (current unit cost × quantity), exactly mirroring
  `TransactionIngredient.costAtUse`. Computed in
  `prepLogStock.ts`'s `applyPrepLogInputEffect`, which now returns a
  per-ingredient breakdown (not just a total) so each row can be
  persisted with its own cost. A raw ingredient's usage now shows real
  cost, not just quantity, wherever it was consumed.
- **`TransactionIngredient.quantity`** — added alongside the fix
  above: it didn't exist before, so sale consumption couldn't show a
  real quantity in a usage history (only cost). The value
  (`MenuIngredient.quantity × Transaction.quantity`) was already being
  computed in `transactionStock.ts`, just not persisted — now it is.
- **Informative ingredient dropdown labels** — `formatIngredientOptionLabel()`
  in `types/ingredient.ts` renders `"Susu UHT — sisa 5.2L, beli 10 Jul, exp 20 Jul"`,
  applied to every raw-ingredient `<select>` (Prep Log inputs, Recipe
  Management's raw ingredient picker). Missing dates are simply
  omitted rather than shown as empty placeholders.
- **`RawIngredient.stok`/`hargaBeli` are no longer freely editable.**
  `PUT /api/ingredients/:id` now only accepts metadata (name, brand,
  category, cost group, unit, low-stock trigger, expiry, image) —
  sending stock/price fields is silently ignored. The only legitimate
  ways stock changes now are:
  - **Automatic consumption** (a Prep Log batch or a sale) — unchanged.
  - **`POST /:id/purchase`** — a new batch arriving at a known price.
    Both quantity and price are *added* onto `stok`/`hargaBeli`, the
    same weighted-average mechanic already used for
    `PreparedIngredient.totalCostBasis` — `hargaBeli` was already
    functioning as a cost basis for current stock (that's what
    `unitCostOf()` = `hargaBeli / stok` always assumed), this just
    makes that explicit and gates it behind a real event instead of a
    free-form number typed into an edit form.
  - **`POST /:id/adjustment`** — an explicit manual correction (a
    stock count found a discrepancy). Always requires a reason.
    `quantityDelta` can be positive or negative; its cost is valued at
    the ingredient's *current* unit cost (there's no independently-known
    price for a "found" or "missing" quantity), which keeps the
    average unchanged by the adjustment itself.
  - Every purchase/adjustment is stored as an immutable
    `RawIngredientStockEvent` row — no PUT/DELETE route, same
    "unalterable log" principle as `Transaction` and `AttendanceLog`.
  - `NewIngredientModal`'s stock/price/purchase-date/purchased-by
    fields are disabled (not hidden — still visible for context) in
    edit mode, with a note pointing to "Record Purchase"/"Adjust
    Stock" on the detail view instead.
- **Usage History panel** (`IngredientDetailModal`) — merges
  `PreparationLogIngredient`, `TransactionIngredient`, and
  `RawIngredientStockEvent` for a given raw ingredient into one
  chronological, signed-quantity timeline (negative = consumed,
  positive = added), each tagged with what kind of event it was, the
  date, quantity, cost, and who recorded it. `GET /api/ingredients/:id/usage-history`
  does the merge server-side so the frontend just renders a flat list.

## Database Restructure — Stock List / Stock Purchase / Repacked Stock

Built from 9 reference screenshots plus a full text spec for the Stock
List page only; the rest (Pop-Up New Stock, Stock Purchase, New/
Unplanned Purchase, Stock Status, Repacked Stock, New Packed Stock)
were inferred from their screenshots alone, per instruction. This
replaces "Database"'s old two-leaf shape (Inventory Log / Recipe
Management) with three: **Stock List**, **Stock Purchase**, and
**Repacked Stock**, sharing one page shell and tab bar. Recipe
Management's route and component are untouched and still fully
functional, but the reference sidebar no longer shows it — a new
"Product" item appears in its place with no spec of its own yet, so
Recipe Management is currently only reachable by direct tab state, not
from the sidebar. "Clean-up Log" is another new sidebar item with no
spec; both it and "Product" render as inert rows (like "Dashboard")
until their pages exist.

- **Stock List is now a table**, not a card grid — Category,
  Sub-Category, Item Name, Current Stock, Trigger Level, Price/Unit,
  Total Value, Supplier, and row-level Edit/Delete, plus **Total
  Value** and **Critical Alerts** summary cards computed over the
  *entire* filtered dataset (via the same stock-status overview the
  "Stock Status" modal uses), not just the current page.
- **Two new free-form fields on `RawIngredient`**: `stockCategory`
  ("Category" — Coffee/Dairy/Packaging/Syrup & Sauces, dropdown +
  add-new) and `supplier`/`supplierContact`. `stockCategory` is
  deliberately distinct from the existing `costGroup` enum (which only
  drives the Sales Log COGS donut) and from the legacy `kategori`
  RAW/PREP marker (kept in the schema for compatibility but no longer
  shown anywhere in the UI — it stopped meaning anything useful once
  `PreparedIngredient` became its own pool). `GET /api/ingredients/taxonomy`
  lists distinct values already in use for both Category and
  Sub-Category dropdowns, mirroring Prep Log's own category picker.
- **"Reset" is PIN-gated against a CEO staff member** — reuses
  `Staff.pin` (already used for check-in/out) rather than inventing a
  separate secret. It deletes every `Purchase`/`PackedStock` record
  outright, then every `RawIngredient` with no dependent Menu/Prep
  Log/Transaction rows — those stay `Restrict` everywhere else in this
  app, so Reset can't silently corrupt a recipe or a sales record; it
  just skips ingredients still in use and reports how many.
- **Stock Purchase reuses the existing card grid** (`IngredientCard`)
  rather than introducing a new card shape — the reference cards show
  the same fields (stock, last update, purchase price) already on that
  component. **"New Purchase"** and **"Unplanned Purchase"** are new
  multi-item flows backed by a new `Purchase`/`PurchaseItem` pair: a
  header record (supplier, purchased by, date) plus one line per item.
  Each line still runs through the exact same `applyPurchase()`
  weighted-average mechanic as the single-item "Record Purchase" already
  on the ingredient detail view (same `RawIngredientStockEvent` audit
  row) — the header is purely an added layer for browsing a multi-item
  buy as one event. Unplanned Purchase additionally lets a line create
  a brand-new `RawIngredient` inline (starting at 0 stock) before
  purchasing into it, for buying something not yet in the system.
- **"Stock Status Overview"** is a shared modal (Stock List and Stock
  Purchase both link to it) splitting every raw ingredient into
  "Available" vs "Critical Depletion" (`stok <= 0` or `EXPIRED`) —
  read-only, no new model, just a different slice of `RawIngredient`.
- **Repacked Stock is a genuinely new concept**, not a rename of
  anything: a new `PackedStock` model represents a raw ingredient
  divided into named, fixed-weight packs (e.g. a 25kg sack repacked
  into 500g bags). It's deliberately **not** part of the dual-source
  recipe framework — `MenuIngredient`/`TransactionIngredient` still
  only know RAW/PREPARED, so a repack is a warehouse/bar-side
  convenience view, not a new sellable ingredient. Creating a batch
  deducts `qty × weightPerPack` from the source ingredient's stock
  once (the pack's `weightUnit` must match the source's own `satuan`,
  so the deduction is unambiguous); nothing downstream consumes a
  `PackedStock` afterward, so its own `stok` only moves via creation or
  deletion. **Deleting restores whatever packs are still on hand**
  back onto the source ingredient (packs already given out can't be
  un-consumed) — the same reverse-the-effect precedent already used
  for deleting a single Preparation Log entry. Editing is metadata-only
  (pack name) for the same reason `EditPrepStockModal` never touches
  `PreparedIngredient.stok` directly: the weight-per-pack was already
  used to compute a real deduction, so changing it after the fact would
  desync the two numbers.
- **Stock code** (`PackedStock.stockCode`, e.g. "BKU-KOP-001") is
  cosmetic/human-readable only, generated from the category/pack name
  plus a running count — same "not the real primary key" convention as
  `Transaction.orderId`.

### Stock Purchase refinement pass (detailed spec + flow diagram)

A follow-up spec (with a system-flow diagram confirming Stock Purchase
*is* the raw-stock ledger that Repacked Stock and Preparation Log both
draw down from automatically — already true before this pass, since
both `PackedStock` creation and Prep Log consumption deduct from the
same `RawIngredient.stok`) refined several pieces built from screenshots
alone:

- **Supplier and Item are now selection-only combobox pickers**
  (`components/Combobox.tsx`) on **New Purchase**, not free text —
  Supplier's options are every distinct supplier already on a Stock
  List ingredient; picking one narrows Item's options to only
  ingredients planned against that supplier. **Purchased By** (on both
  New Purchase and Unplanned Purchase) is the same combobox pattern
  pulled from Team & Attendance's staff roster (`fetchAllStaff()`),
  storing the nickname — same convention `CheckInOutModal` already
  uses. Typing without confirming a match (click or Enter) leaves the
  field empty, since these three fields must reference a real record,
  not an arbitrary string — Supplier on *Unplanned* Purchase is the one
  exception, deliberately still free text, since that flow exists
  specifically for buying from a supplier not yet in the system.
- **Unplanned Purchase's Type/Category/Unit are now proper
  dropdown-plus-add-new controls** (previously Type/Category were free
  text and Unit was plain text) — mapped as **Type → `stockCategory`**
  and **Category → `subKategori`**, one level broader than Stock List's
  own "Category"/"Sub-Category" labels for those same two fields. This
  mapping is inferred, not explicitly confirmed: it's the only
  consistent reading given Stock List's Add New Stock popup already
  established Category=broad/Sub-Category=specific, and this newer
  spec introduces "Type" alongside "Category" as a *second*, broader
  dimension rather than replacing that pair.
- **Stock Purchase's card badge is now a real 3-tier "In Stock / Low
  Stock / Out of Stock"** (`utils/stockTier.ts`), computed purely from
  `stok` vs. `lowStockThreshold` per the spec's explicit rule. This is
  intentionally a separate, frontend-only derivation from
  `RawIngredient.status` — that field still blends "low" and "zero"
  into one `LOW_STOCK` bucket and also factors in expiry, and continues
  driving Stock List's own coloring and the Sales Log's low-stock flag
  unchanged; nothing there needed to move to a 3-tier model.
- **Stock Purchase gained its own Filter panel**
  (`PurchaseFilterPanel.tsx` + `PurchaseFilterState`), distinct from
  Stock List's: Supplier, Item, Type, Category, stock-tier Status, and
  Purchase Month. `GET /api/ingredients` gained matching `supplier`/
  `itemName`/`stockTier` query params; `stockTier` is the one filter
  that can't be expressed as a normal Prisma `where` (it compares two
  columns of the same row — `stok` vs. `lowStockThreshold` — which
  isn't a column-to-literal comparison), so that branch fetches the
  already-filtered set, applies the tier check and pagination in
  application code, and returns early. Fine at this dataset's scale;
  would need `$queryRaw` (or a generated/computed column) to stay
  index-friendly at real scale.
- `GET /api/ingredients/taxonomy` now also returns distinct
  `suppliers` and `units` (satuan) alongside categories/sub-categories,
  feeding the new combobox/dropdown options above.

### Fix: Stock List's plan was leaking into Stock Purchase's actual stock

A real modeling bug from the first pass of this feature: Stock List's
"Add New Stock" form wrote its "Stock Planned" quantity straight into
`RawIngredient.stok` — the same field Stock Purchase reads as *actual*
on-hand quantity. So planning 12.5kg of something immediately made it
look like 12.5kg had actually been bought, with no real purchase ever
recorded. Stock List is a plan for the month; Stock Purchase is what's
actually been bought against that plan — they were never supposed to
share one number.

Fixed by splitting the model into two clearly separate pairs (see the
`RawIngredient` model comment in schema.prisma for the full rationale):

- **`stockPlanned` / `pricePerUnit`** — Stock List's own plan: this
  month's target quantity and a reference/budget price. Freely
  editable any time (`PUT /api/ingredients/:id`), since revising a
  plan isn't a real stock movement. Total Value everywhere on Stock
  List (`stockPlanned × pricePerUnit`) now reads these, not the actual
  cost basis.
- **`stok` / `hargaBeli`** — unchanged in spirit from before this fix,
  now correctly isolated: the actual physical quantity on hand and its
  running weighted-average cost basis, moved only by a real
  `RawIngredientStockEvent` (a Purchase or Adjustment). **Both now
  start at 0/null when a Stock List entry is created** — nothing has
  actually been bought yet — and only grow once a real New Purchase,
  Unplanned Purchase, or Record Purchase happens.

Ripple effects of the fix:
- **"Add New Stock" no longer has Date Purchased or Purchased By
  fields** — those describe a real purchase event, which doesn't exist
  yet at planning time. (They still appear, correctly, on New Purchase/
  Unplanned Purchase, and get populated on the ingredient once a real
  purchase is recorded against it.)
- **Stock List's table** shows both **Stock Planned** and **Actual
  Stock** as separate columns now (the latter colored by real
  depletion) so the two numbers are directly comparable at a glance,
  rather than only one being visible.
- **Stock Purchase's card footer** shows the real average cost per
  unit (`hargaBeli / stok`) once something's actually been purchased,
  falling back to the planned reference price (labeled "Planned:") for
  items with no purchase history yet — showing `hargaBeli` directly as
  if it were a per-unit price was also wrong (it's a running total
  cost basis, not a unit price).
- Stock List's own price-range filter now filters on `pricePerUnit`,
  not the (now purchase-only) `hargaBeli`.

## Category List — new Master Data module

Built from a full text spec (`docs`-style module doc) plus 6 reference
screenshots covering the Category List table, its "Add New Category"
modal, and its read-only "Category" detail modal for both tabs. Two
independent classification domains sharing one page shell + tab bar,
per the spec's own "Module Overview":

- **`InventoryCategory`** (new model) groups Stock List items —
  `inventoryType` (free-form top grouping, e.g. "Raw Materials",
  "Beverages", "Packaging"; left as a string rather than a fixed
  Raw Material/Non Raw Material/Semi Finished enum, since the
  reference table's own example rows use more distinct values than
  that three-way split), `name`, `description`, `status`. A Category
  Name can repeat across different Inventory Types but not twice
  within the same one (`@@unique([inventoryType, name])`), exactly
  the spec's own validation example.
- **`ProductCategory`** (new model) groups Products (`Menu`) — no
  Inventory Type dimension, `name` unique across the whole table.
  Deliberately independent from the existing `Menu.segment` enum
  (`ESPRESSO_BASED`/`NON_COFFEE`/`PASTRY_FOOD`), which is untouched
  and keeps driving the Sales Log Net Income/COGS donuts — this is a
  second, simpler grouping used only by Category List and the New/
  Edit Product modal's own optional "Product Category" dropdown.
- **Neither category stores stock/quantity itself.** "Total Items"/
  "Total Products" are always a live `COUNT` over the new
  `RawIngredient.inventoryCategoryId` / `Menu.productCategoryId`
  relations (both additive, nullable FKs — every existing row keeps
  working unchanged with the field simply unset), computed in
  `categoryController.ts` and never a stored number — equivalent to
  the spec's own `SELECT * FROM stock_items WHERE inventory_category =
  ...` example, just as a real relation instead of a string match.
  The Detail modal's own item/product list (and count) update
  automatically the moment something is tagged or untagged, with no
  extra wiring needed.
- **Delete is blocked with a friendly, count-specific message** while
  any Stock List item / Product still references a category — the
  spec's own "Recommended Improvements" rule ("cannot be deleted until
  those relationships are removed"), checked explicitly in the
  controller before deleting, with `onDelete: Restrict` in the schema
  as a safety net. **Status is kept** (ACTIVE/INACTIVE, shown as a
  pill) even though that same "Recommended Improvements" section
  suggests dropping it in favor of the delete-blocking rule alone —
  the reference modals explicitly show a Status field/badge, so it's
  built as specified; removing it later is a one-field change.
- **Inventory Type gets its own dropdown-plus-add-new control**
  (`GET /api/inventory-categories/types`), same pattern as
  `RawIngredient.stockCategory`'s existing taxonomy endpoint and the
  Add New Stock form's own Category field.
- **Tagging a Stock List item or Product with a category** happens
  from the existing Add New Stock (`NewIngredientModal`) and New/Edit
  Product (`NewProductModal`) forms via a new optional "Inventory
  Category" / "Product Category" dropdown, rather than from the
  read-only Category Detail modal — the spec explicitly marks that
  modal read-only ("does NOT store any item"), so the write side has
  to live somewhere else. Both dropdowns are optional; an untagged
  item/product simply doesn't count toward any category yet.
- **Export** offers Excel/PDF (`ExportMenu` + `utils/exportTable.ts`)
  rather than the spec's literal "Excel, CSV" pairing — same
  substitution already used by every other Export button in this app
  (Stock List, Stock Purchase, Repacked Stock), so Category List
  matches existing convention instead of introducing a one-off CSV
  path.
- **Global top bar**: per an explicit follow-up request, the search
  box + filter button visible top-right in every Category List
  reference screenshot (identical regardless of page) is now a shared
  `components/TopBar.tsx`, rendered at the top of every page's own
  `<main>`, sharing its row with that page's breadcrumb (left) instead
  of the breadcrumb sitting alone on its own line. **Deliberately
  visual-only** — there's no spec for what a cross-app global search
  should search across, or what the filter button should filter, so
  building real behavior behind either would mean guessing a whole
  feature. The search input is a normal controlled field (feels alive,
  not disabled) but isn't wired to anything yet; the filter button has
  no panel behind it. This is completely separate from each page's own
  existing search/filter (e.g. Category List's own "Search..." box and
  Filter dropdown inside its table toolbar) — those already work and
  are untouched. Breadcrumb text itself was also normalized while
  wiring this up: every page now shows its sidebar **group** name
  ("Master Data", "Inventory", "Staff", "Operations"), not the leaf
  page name, matching the pattern Category List and Team & Attendance
  already used (Clean-up Log's breadcrumb changed from "Clean-up Log"
  to "Operations" to match).
- **Search/Filter migration into the top bar (pure refactor, zero new
  logic)**: the top bar's search+filter started out purely visual (see
  above); this follow-up request moved every page's OWN existing
  search box and filter button+panel into it, and deleted the old
  ones, with **zero new state, hooks, API calls, or handlers written**
  — every `useState`, `useCallback`, fetch call, and `onChange` is the
  exact same one that was already there.
  - **Pages with no per-tab sub-components** (Sales Log, Products,
    Preparation Log): trivial — the search/filter JSX was already
    inside the same function component that renders `TopBar`, so it's
    passed straight through as `TopBar`'s new `search`/`filter` props,
    unchanged, and removed from its old spot below the title.
  - **Pages with per-tab sub-components** (Category List's two tabs;
    Stock List/Purchase/Repacked's three tabs; Staff/Attendance's two
    tabs) needed one extra mechanism, since the search/filter state
    lives inside a CHILD component while `TopBar` is rendered by the
    parent: for Stock List/Purchase/Repacked, `DatabaseHeader` (each
    tab's own shared header, already rendered per-tab) simply grew
    `search`/`filter` passthrough props to `TopBar`, no lifting needed.
    For Category List and Staff/Attendance, `TopBar` exposes empty
    ref-callback "slot" `<div>`s (`onSearchSlot`/`onFilterSlot`); the
    parent page stores those DOM nodes in state and passes them down;
    the active tab then renders its own already-existing search/filter
    JSX through `React.createPortal` (via a small `TopBarPortal`
    helper in `TopBar.tsx`) into those nodes instead of inline. A
    portal keeps the JSX logically owned and rendered by the same tab
    component with the same closure — the state, fetch call, and
    debounce never move, only the DOM location of that already-working
    output does.
  - **Not everything below the title was search/filter** — several
    tabs had a third element sharing that row (Stock Purchase/Repacked
    Stock's "Stock Status" button, Stock List's Month/Year date
    filter). Those aren't the Search Bar or Filter Button this request
    was about, so they were left in place as their own row, just
    below the now-relocated search/filter (same treatment already
    established for Preparation Log's Year/Month/Batch bar).
  - **Pages with no old search/filter at all** (Dashboard, Clean-up
    Log): nothing to migrate — `TopBar`'s `search`/`filter` props are
    simply omitted, so nothing renders there (no fake placeholder).
  - **Sales Log** has a search box but no filter button — only
    `search` is passed to `TopBar` for that page.
- **Action buttons aligned with the page title** — a follow-up
  correction: Category List's Export/New Item had ended up in their
  own row below the tab bar (an oversight from the search/filter
  migration above), when the reference screenshot shows them sharing
  the title row instead — same problem, same fix as search/filter:
  `CategoryListPage` grew one more portal slot (`actionsSlot`, in the
  title row next to "Category List"), and both tabs portal their
  Export+New Item there instead of rendering their own row. Every
  other page (Products, Preparation Log, Sales Log, Clean-up Log,
  Stock Purchase/Repacked Stock via `DatabaseHeader`'s `actions` prop,
  Staff's "Add Staff") already had its action buttons in the title row
  from the start — nothing to change there.
- **Stock List overhaul** (visual-only where noted; the Inventory
  Type/Category change below is a deliberate, explicitly-requested
  exception):
  - **No more shared tab bar.** Stock List used to share
    `DatabaseHeader`'s tab bar with Stock Purchase/Repacked Stock (all
    three were tabs of one "Database" concept); it's now a fully
    standalone page — its own `TopBar` call directly in `StockListTab`
    instead of going through `DatabaseHeader`. Stock Purchase and
    Repacked Stock are untouched, still sharing their existing
    (2-of-3-tabs-shaped) `DatabaseHeader` between just the two of them.
  - **One consolidated action row**, left to right exactly as
    specified: Reset, Export, Download Template, Import Data, New Item
    — same 5 components/handlers as before (`ResetConfirmModal`
    trigger, `ExportMenu`, the still-disabled "coming soon" Download
    Template button, `StockListImportButton`, and the create-modal
    trigger), just gathered into the title row instead of split across
    the old header's `actions` slot and the Summary-cards row.
    **Renamed** "New Stock List" → "New Item" (label only).
  - **Month/Year date filter removed** from view. `FilterState.month`,
    its default, and the backend query behavior are all untouched —
    only the standalone `<input type="month">` row is gone, so this
    filter dimension is simply not reachable from the UI anymore
    (kept rather than excised from the shared `FilterState` type,
    since business logic/state/API were asked to stay unchanged).
  - **Total Value / Total Item summary cards removed** from view.
    `totalValue`/`totalItemCount` state and the `fetchStockStatusOverview()`
    call inside `load()` are untouched (still computed on every load,
    same as before) — same reasoning as the date filter: this was a
    visual-only request, so the underlying computation was left alone
    even though nothing currently displays it.
  - **Search + Filter unchanged**, already living in `TopBar` from the
    earlier migration — nothing new needed here.
  - **Table/import/export/pagination/edit/delete**: untouched.
  - **Inventory Type / Category columns** (the one deliberately
    non-visual change in this batch, explicitly requested): the Add
    New Stock modal's old free-text "Category"/"Sub-Category" fields
    (with their own "+ Add new…" typeahead mode) are gone from
    `NewIngredientModal.tsx`, replaced by two cascading dropdowns —
    **Inventory Type** then **Category** — sourced from Category
    List's own Inventory Categories (`fetchAllInventoryCategories()`),
    resolving to `inventoryCategoryId`. The Stock List table's
    "Category"/"Sub-Category" columns are renamed **"Inventory Type"**/
    **"Category"** and now read `ing.inventoryCategory?.inventoryType`/
    `.name` (the linked record) instead of the old free-text
    `stockCategory`/`subKategori` strings. Excel/PDF export column
    headers match.
    - `stockCategory`/`subKategori` themselves are **not removed** —
      `StockListImportButton`'s bulk Excel import still reads a
      "Category"/"Sub-Category" column from the spreadsheet straight
      into those exact fields, and half a dozen other
      components/pages (Purchase filters, Prep Log, Repacked Stock
      cards, detail modals) still read them — none of that was asked
      to change, so those fields, that import mapping, and every other
      consumer are all untouched. The modal simply stops being a way
      to *edit* them by hand; existing values (from import or old
      data) are preserved and still visible everywhere else they
      already showed up.
    - Backend: `getIngredients`, `getIngredientById`, `createIngredient`,
      and `updateIngredient` now `include: { inventoryCategory: true }`
      so the frontend gets the linked record's `inventoryType`/`name`
      without a second round-trip per row — additive only, no schema/
      migration change (the relation already existed from the earlier
      Category List work).
- **Adjustment**: the modal's Inventory Type/Category picker went from
  two cascading dropdowns back to **one combined selection-only
  dropdown**, per an explicit follow-up — each option reads
  `"{inventoryType}—{name}"` (e.g. "Raw Material—Coffee Beans") and
  resolves straight to `inventoryCategoryId`; there's no free-typing
  path (a plain `<select>`, same as everywhere else this app uses a
  closed list), so the earlier two-step "pick a type, then pick a
  category within it" flow and its `selectedInventoryType` state are
  gone. The Stock List table still splits this back into two separate
  "Inventory Type"/"Category" columns on display — only the *picking*
  UI is one dropdown, not the *stored data or table columns*.
- **Divider between header and table**: Stock List's action row and
  its table are now separated by a plain `border-t` rule, matching the
  reference screenshot.
- **Sidebar restructure**: per an explicit follow-up request with its
  own reference screenshot, the sidebar's expanded view is now **five
  flat, always-visible sections** — Navigation, Master Data, Inventory,
  Staff, Operations — replacing the earlier "Inventory/Database are
  pure toggles" collapsible-group pattern entirely (no chevron/expand
  affordance anywhere in the reference; every section behaves like
  "Navigation" already did).
  - **Master Data**: Category List, Stock List, Repacked Items, Prep
    Items, Products, Suppliers. Only Category List/Stock List/Products
    have a page behind them; **Repacked Items, Prep Items, and
    Suppliers are rendered as inert, disabled rows** ("Coming soon"
    tooltip) — same precedent this app already used for a nav entry
    that arrives ahead of its page (see "Product"/"Clean-up Log"
    earlier in this doc). No spec/screenshots exist yet for what those
    three pages should contain, so nothing was guessed.
  - **Inventory**: Stock Purchases, Repacked Stock, Preparation Log —
    unchanged pages, just moved out of Master Data's old nesting into
    their own flat section (`RawIngredients.tsx`'s shared breadcrumb is
    now per-tab: "Master Data" for Stock List, "Inventory" for Stock
    Purchase/Repacked Stock, since a single fixed breadcrumb would now
    be wrong for at least one of the three).
  - **Staff**: split from one "Team & Attendance" leaf into two —
    **Staff** and **Attendance** — mirroring the Master Data leaves'
    own `initialTab`-prop convention: `TeamAttendancePage` keeps its
    existing two-tab shell (Team Parang roster / Attendance History)
    unchanged, just driven by a prop instead of its own internal
    `useState`, so either sidebar leaf can be the highlighted/active
    one and clicking the in-page tab buttons now navigates (calls
    `onNavigateTab`) rather than only flipping local state.
  - **Products** display label is now plural ("Products") to match the
    reference — display-only, the `products` route/tab key and
    `ProductsPage` are unchanged, same rename precedent as "Raw
    Ingredients" → "Inventory Log" earlier in this doc.
  - Collapsed icon-rail mode is unaffected in spirit — it already
    flattened every leaf into one list; it now simply omits the
    remaining inert Master Data placeholders (nothing to navigate to).
    (Originally three — Repacked Items, Prep Items, Suppliers — now
    two, since Suppliers has a real page as of the module below.)

## Suppliers — new Master Data module

Built from a written spec (framed as a Next.js 15/shadcn/TanStack Table
prompt, which doesn't match this project — implemented instead with
this app's actual stack and existing component/page conventions) plus
4 reference screenshots (Suppliers list, Add New Supplier modal, Select
Stock Items modal, Supplier Details modal).

- **`Supplier` + `SupplierInventory`** (new models) — deliberately
  separate from the older free-text `RawIngredient.supplier`/
  `supplierContact` fields and `Purchase.supplier` (neither touched or
  migrated). `SupplierInventory` is a pure join table to `RawIngredient`
  ("Supplier does NOT own inventory categories. Supplier only links to
  Stock Items... No duplicated inventory information.") — Inventory
  Type/Category/Item Name are always read live through
  `rawIngredient.inventoryCategory`, never stored on the link itself.
  Both relations `onDelete: Cascade` — a link row carries no
  independent data worth protecting the way a Purchase does, so
  deleting a Supplier or a Stock List item just drops the link, not
  the other side (unlike Inventory/Product Categories' `Restrict`).
- **"Total Purchases"/"Last Purchase Date"** (Supplier Details modal)
  are derived by name-matching `Purchase.supplier` (a free-text field
  set per purchase) against `Supplier.supplierName` — the closest
  honest bridge to existing purchase history without adding a real
  `supplierId` FK to `Purchase`, which nothing asked for. A purchase
  recorded under a differently-typed supplier name won't be picked up.
- **Filter dropdown's Inventory Type/Category options** come from
  `GET /api/suppliers/filter-options`, which only surfaces types/
  categories that some *linked* Stock List item actually has — not the
  full Category List — per "Filter options... are generated
  dynamically from linked Stock Items."
- **Select Stock Items modal** reuses the existing
  `fetchAllIngredients` (same function Stock Purchase/Products already
  use) — no new "browse stock" endpoint, and no manual item-creation
  path anywhere in this flow ("This modal references Stock List. Do
  NOT allow manual item creation.").
- **Category pill colors** (Coffee Beans/Packaging/Dairy/etc. in the
  Select Stock Items, Linked Inventory Items, and Supplier Details
  tables) are assigned by hashing the category name against a fixed
  8-color pastel palette (`utils/categoryPillColor.ts`) — deterministic
  per name, so the same category always renders the same color
  everywhere, rather than copying the reference screenshots' own
  colors literally (those screenshots show "Coffee Beans" in three
  different colors across the three of them, so there's no single
  consistent mapping to copy).
- **Two small, deliberate corrections from the reference screenshots**,
  same "obvious copy-paste artifact" reasoning already used elsewhere
  in this app: the Add New Supplier modal's submit button reads **"Save
  Supplier"**, not the screenshot's "Save Category" (evidently reused
  from the Category List modal); and the page's "New Item" button (and
  a "Reset" button with no defined behavior anywhere in the written
  spec) reads **"New Supplier"** instead, matching the spec's own text
  and the modal's own title — "Reset" was dropped rather than guessed
  at, since nothing describes what it should do for Suppliers.
- **"Edit Notes"** (Supplier Details modal) doesn't get its own
  standalone editor — it opens the same Edit Supplier modal already
  used for everything else, since notes is just one more field on that
  record.
- **"View in Stock List"** navigates to the Stock List page without
  deep-linking a supplier filter — Stock List's own `FilterState` has
  no supplier dimension, so this is the same "shortcut button, no new
  filter invented" scope decision as Category List's own Detail modal.
- **Sidebar**: Suppliers moves from an inert placeholder to a real
  Master Data leaf (`components/suppliers/` folder structure follows
  the spec's own requested component list).

## Follow-up batch: dividers, Reset everywhere, Stock List overhaul

Four separate adjustments requested together.

**1. Header/table divider**, applied consistently to every Master Data
list page that didn't already have one (Category List's both tabs,
Products, Suppliers — Stock List already got this in an earlier pass).

**2. Reset button on every Master Data menu**, confirmation phrase
"confirm reset {menu}" per an explicit naming convention (e.g.
"confirm reset suppliers"):
- `ResetConfirmModal.tsx` went from a Stock-List-only component
  (hardcoded phrase/warning/API call) to a generic one taking `title`,
  `confirmationPhrase`, `warningText`, and `onConfirm` as props — one
  shared component for all four menus instead of near-duplicate copies.
- New backend `reset*` endpoints, each following Stock List's own
  "detach, don't block" precedent rather than failing on
  still-referenced rows:
  - `resetCategoryListData` (categoryController.ts) — wipes BOTH
    Inventory and Product Categories in one call (Category List is one
    menu with two tabs, so its one Reset button resets the whole
    thing), detaching every RawIngredient/Menu's category tag first.
  - `resetProductsData` (menuController.ts) — deletes every Menu;
    `MenuIngredient` cascades, and `Transaction.menu` is already
    `onDelete: SetNull` with `menuName` snapshotted, so past Sales Log
    entries keep their recorded product name.
  - `resetSuppliersData` (supplierController.ts) — deletes every
    Supplier; `SupplierInventory` cascades automatically, so linked
    Stock List items are untouched, just unlinked.
  - Stock List's own existing `resetStockData`/"confirm reset stock
    list" was untouched, just re-pointed at the now-generic modal.

**3 & 4. Stock List's Add New Stock modal — auto-derived
Supplier/Contact/Phone, and a full rebuild to match a new reference
screenshot:**
- **Supplier/Contact Person are no longer typed into this modal at
  all.** Stock List's table "Supplier" column, `StockListDetailModal`
  (which also gained a Phone row that didn't exist before), and the
  Stock List Excel/PDF export now all read live off whichever real
  Supplier(s) (Master Data › Suppliers) are linked to that item via
  `supplierLinks`, falling back to the legacy `supplier`/
  `supplierContact` free-text fields only when nothing is linked yet
  (new helper: `utils/supplierInfo.ts`). Those legacy fields, and
  `StockListImportButton`'s Excel-column mapping into them, are
  untouched — Import Data still works exactly as before; only this
  modal's manual-entry UI for them is gone. Backend: every
  ingredient query (`getIngredients` ×2, `getIngredientById`,
  `createIngredient`, `updateIngredient`) now also
  `include: { supplierLinks: { include: { supplier: true } } }`.
- **Base Unit and Purchase Unit are now both always-present, parallel
  fields** — replacing the old optional "Buying by pack instead?"
  toggle entirely (every item now has both from the start, matching
  the reference screenshot). Base Unit's amount+dropdown is
  `weightPerPack`/`weightPerPackUnit`, which now also sets `satuan`
  directly (the two are unified — no more two independently-settable
  fields that usually just happened to match). Purchase Unit's own
  amount box is fixed at 1 (disabled) — matching the reference
  screenshot's parallel layout, but the only real, storable quantity
  is `planningUnit` (which container type) plus Base Unit's own
  conversion factor; there's no second independent number to persist
  for "how many of the purchase unit," so nothing was invented for it.
  Base Unit options: gram/kg/mL/L/pcs. Purchase Unit options:
  pack/box/sack/carton/unit.
- **Trigger Level's unit is now a click-to-toggle** (the unit label
  itself is a button, not a dropdown) between Base Unit and Purchase
  Unit — a genuinely new per-item choice, not just inherited from
  whichever unit Stock Planned happens to use. New schema field
  `RawIngredient.lowStockThresholdUnit` (`LowStockThresholdUnit`:
  BASE | PURCHASE, default PURCHASE) records which one; toggling
  converts the stored number using `weightPerPack` as the ratio so the
  real-world threshold quantity never silently changes just because
  its *display* unit did. `comparableLowStockThreshold` (both the
  backend's `utils/stockStatus.ts` and its frontend mirror
  `utils/stockTier.ts`) now short-circuits to "no conversion needed"
  whenever the threshold is already in BASE, instead of always
  assuming Purchase Unit — every place that displays Trigger Level's
  own unit label (Stock List's table/export, `IngredientDetailModal`)
  was updated to match, and Stock List's Actual-Stock low-stock
  highlighting now also fires when the threshold is BASE-denominated
  (previously only when there was no Purchase Unit at all).
- Stock Planned's own unit remains fixed to Purchase Unit, not
  toggleable — unchanged from before, and explicit in the request.
- Field labels in this modal are now uppercase (ITEM NAME, BASE UNIT,
  etc.), matching the reference screenshot exactly; every other
  modal's labels are untouched.
- **A caveat worth flagging**: this session's own tooling for
  verifying frontend changes (esbuild) only checks JavaScript syntax,
  not real TypeScript type errors — there's no way to run this
  project's actual `tsc`/Vite build in this environment (no installed
  `node_modules`). Every `NewIngredientForm` object literal was
  reviewed by hand for missing required fields (only two exist in the
  whole codebase: this modal itself and `StockListImportButton.tsx`,
  both confirmed complete), but running `npm run build` once after
  pulling these changes is a good idea to catch anything that slipped
  through that manual review.


by roid falah