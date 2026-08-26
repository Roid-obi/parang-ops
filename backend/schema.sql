-- ============================================================================
-- PARANG OPS — DATABASE SCHEMA
-- SQLite dialect. Mirrors "Parang Ops Full Technical Specification v2.0"
--
-- Design notes / deliberate simplifications from the spec (documented, not
-- accidental):
--   - category / sub_category are free TEXT on `items` rather than separate
--     master tables, to match the original mockup's simple dropdowns. Promote
--     to FK tables later if category governance becomes a real need.
--   - `unplanned_purchases` is NOT a separate table. Unplanned purchases are
--     `purchase_orders` with source_type='unplanned' and status auto-set to
--     'received' on save (no draft/approval step) — same ledger posting path,
--     less duplicated logic, identical business rules to the spec.
--   - repack "run" + "lot" are merged into a single `repack_batches` row
--     (1 run -> 1 lot in this MVP). Splitting into multiple lots per run is a
--     documented future enhancement (see README).
--   - Auth is a lightweight `users.role` check passed via request headers,
--     not a full auth system. Swap for real auth/session middleware later.
-- ============================================================================

PRAGMA foreign_keys = ON;

-- ----------------------------------------------------------------------------
-- USERS & LOCATIONS & SUPPLIERS (master reference data)
-- ----------------------------------------------------------------------------
CREATE TABLE users (
    id              TEXT PRIMARY KEY,
    name            TEXT NOT NULL,
    role            TEXT NOT NULL CHECK (role IN ('staff', 'shift_lead', 'manager')),
    avatar_initials TEXT,
    created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE locations (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL UNIQUE,
    type        TEXT NOT NULL CHECK (type IN ('warehouse', 'bar', 'kitchen')),
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE suppliers (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL UNIQUE,
    contact     TEXT,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ----------------------------------------------------------------------------
-- ITEMS (master SKU data) — Stock List module (spec §1)
-- ----------------------------------------------------------------------------
CREATE TABLE items (
    id                          TEXT PRIMARY KEY,
    name                        TEXT NOT NULL,
    name_normalized             TEXT NOT NULL,        -- lowercased/trimmed, for dedupe checks
    category                    TEXT NOT NULL,
    sub_category                TEXT NOT NULL,
    base_uom                    TEXT NOT NULL,         -- unit all ledger math is done in
    purchase_uom                TEXT NOT NULL,
    purchase_to_base_factor     NUMERIC NOT NULL CHECK (purchase_to_base_factor > 0),
    consumption_uom             TEXT NOT NULL,
    base_to_consumption_factor  NUMERIC NOT NULL CHECK (base_to_consumption_factor > 0),
    trigger_level                NUMERIC NOT NULL DEFAULT 0,
    reorder_qty                  NUMERIC NOT NULL DEFAULT 0,
    shelf_life_days              INTEGER,               -- NULL = non-perishable
    preferred_supplier_id        TEXT REFERENCES suppliers(id),
    location_id                  TEXT NOT NULL REFERENCES locations(id),
    current_avg_cost             NUMERIC NOT NULL DEFAULT 0,   -- cached weighted-avg cost per base_uom
    is_active                    INTEGER NOT NULL DEFAULT 1,   -- soft delete
    created_at                   TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at                   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX idx_items_name_normalized_active
    ON items(name_normalized, location_id) WHERE is_active = 1;

CREATE TABLE item_price_history (
    id                          TEXT PRIMARY KEY,
    item_id                     TEXT NOT NULL REFERENCES items(id),
    ref_document_type           TEXT NOT NULL,
    ref_document_id             TEXT NOT NULL,
    price_per_purchase_unit     NUMERIC NOT NULL,
    effective_date              TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ----------------------------------------------------------------------------
-- THE LEDGER — single source of truth for every quantity in the system.
-- APPEND-ONLY. Never UPDATE or DELETE a row here. (spec §7)
-- ----------------------------------------------------------------------------
CREATE TABLE inventory_transactions (
    id                  TEXT PRIMARY KEY,
    item_id             TEXT NOT NULL REFERENCES items(id),
    location_id         TEXT NOT NULL REFERENCES locations(id),
    txn_type            TEXT NOT NULL CHECK (txn_type IN (
                            'purchase', 'repack_in', 'repack_out',
                            'prep_produce', 'prep_consume', 'sale_consume',
                            'opname_adjustment', 'transfer_in', 'transfer_out'
                         )),
    qty_delta           NUMERIC NOT NULL,   -- signed, always in item.base_uom
    ref_document_type   TEXT NOT NULL,
    ref_document_id     TEXT NOT NULL,
    actor_id            TEXT NOT NULL REFERENCES users(id),
    idempotency_key      TEXT UNIQUE,
    notes                TEXT,
    created_at           TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_txn_item ON inventory_transactions(item_id);
CREATE INDEX idx_txn_location ON inventory_transactions(location_id);
CREATE INDEX idx_txn_ref ON inventory_transactions(ref_document_type, ref_document_id);

-- ----------------------------------------------------------------------------
-- AUDIT LOG — technical/compliance trail for non-quantity field changes (§0.4)
-- ----------------------------------------------------------------------------
CREATE TABLE audit_log (
    id              TEXT PRIMARY KEY,
    entity_type     TEXT NOT NULL,
    entity_id       TEXT NOT NULL,
    actor_id        TEXT NOT NULL REFERENCES users(id),
    action          TEXT NOT NULL CHECK (action IN ('create', 'update', 'delete')),
    field_changed   TEXT,
    old_value       TEXT,
    new_value       TEXT,
    created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ----------------------------------------------------------------------------
-- PURCHASING — Planned + Unplanned unified (spec §2)
-- ----------------------------------------------------------------------------
CREATE TABLE purchase_orders (
    id                      TEXT PRIMARY KEY,
    source_type             TEXT NOT NULL CHECK (source_type IN ('planned', 'unplanned')),
    supplier_id             TEXT REFERENCES suppliers(id),
    supplier_name_freeform  TEXT,              -- used only when source_type='unplanned' and supplier not in master data
    status                  TEXT NOT NULL CHECK (status IN (
                                'draft', 'approved', 'partially_received',
                                'received', 'reconciled', 'cancelled'
                             )),
    purchased_by            TEXT NOT NULL REFERENCES users(id),
    approved_by             TEXT REFERENCES users(id),
    order_date               TEXT NOT NULL DEFAULT (datetime('now')),
    expected_delivery_date   TEXT,
    created_at                TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at                TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE purchase_order_items (
    id                          TEXT PRIMARY KEY,
    purchase_order_id           TEXT NOT NULL REFERENCES purchase_orders(id),
    item_id                     TEXT NOT NULL REFERENCES items(id),
    qty_ordered                 NUMERIC NOT NULL,   -- in item.purchase_uom
    qty_received                 NUMERIC,             -- NULL until goods-received step
    price_per_purchase_unit      NUMERIC NOT NULL,
    condition_on_arrival          TEXT CHECK (condition_on_arrival IN ('accepted', 'rejected', 'partial'))
);

-- ----------------------------------------------------------------------------
-- REPACKED STOCK (spec §3) — run + lot merged for MVP
-- ----------------------------------------------------------------------------
CREATE TABLE repack_batches (
    id                      TEXT PRIMARY KEY,
    lot_id                  TEXT NOT NULL UNIQUE,      -- e.g. BKU-KOP-001-20260715-A
    source_item_id          TEXT NOT NULL REFERENCES items(id),
    output_item_id          TEXT NOT NULL REFERENCES items(id),
    input_qty_consumed      NUMERIC NOT NULL,          -- in source item's base_uom
    output_qty_produced     NUMERIC NOT NULL,          -- in output item's base_uom
    yield_loss_qty          NUMERIC NOT NULL,
    yield_loss_pct          NUMERIC NOT NULL,
    pack_name               TEXT NOT NULL,
    qty_packs               INTEGER NOT NULL,
    weight_per_pack         NUMERIC NOT NULL,          -- in output item's consumption_uom
    location_id             TEXT NOT NULL REFERENCES locations(id),
    produced_by              TEXT NOT NULL REFERENCES users(id),
    produced_at               TEXT NOT NULL DEFAULT (datetime('now')),
    expiry_date               TEXT,                     -- derived: produced_at + shelf_life_days
    status                    TEXT NOT NULL DEFAULT 'in_stock'
                              CHECK (status IN ('in_stock', 'out_of_stock', 'expired', 'written_off'))
);

-- ----------------------------------------------------------------------------
-- RECIPE BOM — shared by Prep Log outputs and (future) Products (spec §4.3, §8)
-- ----------------------------------------------------------------------------
CREATE TABLE products (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL UNIQUE,
    price       NUMERIC NOT NULL DEFAULT 0,
    is_active   INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE recipe_bom (
    id                  TEXT PRIMARY KEY,
    parent_type         TEXT NOT NULL CHECK (parent_type IN ('product', 'prep_output')),
    parent_id           TEXT NOT NULL,        -- FK to products.id OR items.id depending on parent_type
    component_item_id   TEXT NOT NULL REFERENCES items(id),
    qty_required        NUMERIC NOT NULL,     -- per 1 unit of parent, in component's consumption_uom
    UNIQUE(parent_type, parent_id, component_item_id)
);

-- ----------------------------------------------------------------------------
-- PREPARATION LOG (spec §4)
-- ----------------------------------------------------------------------------
CREATE TABLE prep_batches (
    id                  TEXT PRIMARY KEY,
    output_item_id      TEXT NOT NULL REFERENCES items(id),
    qty_produced        NUMERIC NOT NULL,     -- in output item's base_uom
    location_id         TEXT NOT NULL REFERENCES locations(id),
    prepared_by         TEXT NOT NULL REFERENCES users(id),
    prepared_at         TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE prep_batch_consumption (
    id                  TEXT PRIMARY KEY,
    prep_batch_id       TEXT NOT NULL REFERENCES prep_batches(id),
    component_item_id   TEXT NOT NULL REFERENCES items(id),
    qty_consumed        NUMERIC NOT NULL      -- in component's base_uom
);

-- ----------------------------------------------------------------------------
-- STOCK OPNAME / ADJUSTMENT (spec §5) — the only legitimate manual-correction path
-- ----------------------------------------------------------------------------
CREATE TABLE opname_sessions (
    id              TEXT PRIMARY KEY,
    location_id     TEXT NOT NULL REFERENCES locations(id),
    status          TEXT NOT NULL DEFAULT 'in_progress'
                    CHECK (status IN ('in_progress', 'submitted', 'approved', 'rejected')),
    submitted_by    TEXT REFERENCES users(id),
    approved_by     TEXT REFERENCES users(id),
    session_date    TEXT NOT NULL DEFAULT (datetime('now')),
    created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE opname_lines (
    id                    TEXT PRIMARY KEY,
    opname_session_id     TEXT NOT NULL REFERENCES opname_sessions(id),
    item_id               TEXT NOT NULL REFERENCES items(id),
    system_qty            NUMERIC NOT NULL,   -- snapshot at session start, in base_uom
    counted_qty           NUMERIC,            -- filled in during counting
    variance              NUMERIC,            -- computed: counted_qty - system_qty
    reason_code           TEXT CHECK (reason_code IN (
                              'spoilage', 'breakage', 'theft_suspected',
                              'count_error', 'expired', 'other'
                           )),
    notes                 TEXT
);
