"""
db.py — SQLite connection management, schema bootstrap, and demo seed data.

Uses Python's stdlib sqlite3 only — zero external dependencies for the data
layer, so this runs anywhere Python 3 runs.
"""
import sqlite3
import os
import uuid
from datetime import datetime, timedelta

DB_PATH = os.path.join(os.path.dirname(__file__), "parang_ops.db")
SCHEMA_PATH = os.path.join(os.path.dirname(__file__), "schema.sql")


def new_id() -> str:
    return str(uuid.uuid4())


def get_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def reset_and_init_db():
    """Drops the existing DB file and rebuilds from schema.sql. Dev/demo use only."""
    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)
    conn = get_connection()
    with open(SCHEMA_PATH, "r") as f:
        conn.executescript(f.read())
    conn.commit()
    conn.close()


def seed_demo_data():
    """
    Populates baseline reference data + a handful of items mirroring the
    original Parang Ops mockups (Espresso Blend No. 1, Fresh Milk, Oatside,
    Caramel Syrup, etc.) so the frontend has something real to render.
    """
    conn = get_connection()
    cur = conn.cursor()

    # --- Users -----------------------------------------------------------
    users = [
        ("u-andi", "Andi Barista", "staff", "AB"),
        ("u-budi", "Budi Kitchen", "shift_lead", "BK"),
        ("u-sari", "Sari Night", "staff", "SN"),
        ("u-owner", "Rina Owner", "manager", "RO"),
    ]
    cur.executemany(
        "INSERT INTO users (id, name, role, avatar_initials) VALUES (?, ?, ?, ?)",
        users,
    )

    # --- Locations ---------------------------------------------------------
    locations = [
        ("loc-warehouse", "Main Warehouse", "warehouse"),
        ("loc-bar", "Front Bar Station", "bar"),
    ]
    cur.executemany(
        "INSERT INTO locations (id, name, type) VALUES (?, ?, ?)", locations
    )

    # --- Suppliers -----------------------------------------------------------
    suppliers = [
        ("sup-sumatra", "Sumatra Roasters", "081200011122"),
        ("sup-greenfield", "Greenfield Dairy", "081233344455"),
        ("sup-oatglobal", "Oat Global Supply", "081255566677"),
        ("sup-ecopack", "EcoPack Solutions", "081277788899"),
        ("sup-monin", "Monin Indo", "081299900011"),
    ]
    cur.executemany(
        "INSERT INTO suppliers (id, name, contact) VALUES (?, ?, ?)", suppliers
    )

    # --- Items (mirrors the original Stock List mockup) ----------------------
    # tuple: id, name, category, sub_category, base_uom, purchase_uom,
    #        purchase_to_base_factor, consumption_uom, base_to_consumption_factor,
    #        trigger_level, reorder_qty, shelf_life_days, preferred_supplier_id,
    #        location_id, current_avg_cost
    items = [
        ("item-espresso", "Espresso Blend No. 1", "Coffee", "Espresso",
         "kg", "sack_25kg", 25, "g", 1000, 2.0, 25.0, 270, "sup-sumatra",
         "loc-warehouse", 245000 / 25),
        ("item-freshmilk", "Fresh Milk (1L)", "Dairy", "Fresh Milk",
         "L", "carton_12L", 12, "ml", 1000, 24.0, 24.0, 10, "sup-greenfield",
         "loc-warehouse", 18500),
        ("item-oatside", "Oatside Barista Edition", "Dairy", "Milk Alternative",
         "L", "carton_12L", 12, "ml", 1000, 12.0, 24.0, 240, "sup-oatglobal",
         "loc-warehouse", 34000),
        ("item-cups", "Paper Hot Cups 8oz", "Packaging", "Hot Cups",
         "pcs", "sleeve_50pcs", 50, "pcs", 1, 500.0, 1000.0, None, "sup-ecopack",
         "loc-warehouse", 850),
        ("item-caramelsyrup", "Caramel Syrup 700ml", "Syrup & Sauces", "Classic Syrups",
         "btl", "btl", 1, "ml", 700, 6.0, 12.0, 540, "sup-monin",
         "loc-warehouse", 115000),
        ("item-filterkenya", "Filter Roast Kenya AA", "Coffee", "Manual Brew",
         "kg", "bag_5kg", 5, "g", 1000, 1.5, 5.0, 270, "sup-sumatra",
         "loc-warehouse", 550000 / 5),
        ("item-sugar", "Granulated Sugar", "Syrup & Sauces", "Raw Ingredient",
         "kg", "sack_50kg", 50, "g", 1000, 5.0, 25.0, None, None,
         "loc-warehouse", 14000),
        ("item-water", "Filtered Water", "Beverage Base", "Base",
         "L", "L", 1, "ml", 1000, 20.0, 50.0, None, None,
         "loc-warehouse", 0),
        ("item-simplesyrup", "Simple Syrup", "Syrup & Sauces", "Prepped",
         "L", "L", 1, "ml", 1000, 3.0, 4.0, 21, None,
         "loc-bar", 0),
        ("item-whippedcream", "Whipped Cream", "Toppings", "Prepped",
         "kg", "kg", 1, "g", 1000, 1.0, 2.0, 3, None,
         "loc-bar", 0),
        ("item-cutthroat", "Iced Cutthroat Packs", "Beverage Base", "Repacked",
         "pack", "pack", 1, "pack", 1, 5.0, 10.0, 5, None,
         "loc-bar", 0),
    ]
    cur.executemany(
        """INSERT INTO items (
            id, name, name_normalized, category, sub_category, base_uom,
            purchase_uom, purchase_to_base_factor, consumption_uom,
            base_to_consumption_factor, trigger_level, reorder_qty,
            shelf_life_days, preferred_supplier_id, location_id, current_avg_cost
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        [
            (i[0], i[1], i[1].strip().lower(), i[2], i[3], i[4], i[5], i[6],
             i[7], i[8], i[9], i[10], i[11], i[12], i[13], i[14])
            for i in items
        ],
    )

    # --- Recipe BOM for Simple Syrup (sugar + water) --------------------------
    cur.execute(
        "INSERT INTO recipe_bom (id, parent_type, parent_id, component_item_id, qty_required) "
        "VALUES (?, 'prep_output', ?, ?, ?)",
        (new_id(), "item-simplesyrup", "item-sugar", 500.0),  # 500g sugar per 1L syrup
    )
    cur.execute(
        "INSERT INTO recipe_bom (id, parent_type, parent_id, component_item_id, qty_required) "
        "VALUES (?, 'prep_output', ?, ?, ?)",
        (new_id(), "item-simplesyrup", "item-water", 500.0),  # 500ml water per 1L syrup
    )

    # --- A sample product wired to a BOM, to demonstrate sale_consume ---------
    cur.execute(
        "INSERT INTO products (id, name, price) VALUES (?, ?, ?)",
        ("prod-icedlatte", "Iced Caramel Latte", 32000),
    )
    for comp_id, qty in [
        ("item-espresso", 18.0),        # 18g coffee
        ("item-freshmilk", 150.0),      # 150ml milk
        ("item-caramelsyrup", 15.0),    # 15ml caramel syrup
    ]:
        cur.execute(
            "INSERT INTO recipe_bom (id, parent_type, parent_id, component_item_id, qty_required) "
            "VALUES (?, 'product', ?, ?, ?)",
            (new_id(), "prod-icedlatte", comp_id, qty),
        )

    conn.commit()

    # --- Opening-balance transactions (so Stock List isn't empty on load) -----
    opening = [
        ("item-espresso", 0.5, "Opening balance"),      # matches CRITICAL example
        ("item-freshmilk", 12.0, "Opening balance"),
        ("item-oatside", 48.0, "Opening balance"),
        ("item-cups", 1200.0, "Opening balance"),
        ("item-caramelsyrup", 4.0, "Opening balance"),
        ("item-filterkenya", 5.5, "Opening balance"),
        ("item-sugar", 20.0, "Opening balance"),
        ("item-water", 100.0, "Opening balance"),
    ]
    for item_id, qty, note in opening:
        cur.execute(
            """INSERT INTO inventory_transactions
               (id, item_id, location_id, txn_type, qty_delta, ref_document_type,
                ref_document_id, actor_id, notes)
               VALUES (?, ?, (SELECT location_id FROM items WHERE id = ?), 'purchase',
                       ?, 'seed', 'seed', 'u-owner', ?)""",
            (new_id(), item_id, item_id, qty, note),
        )

    conn.commit()
    conn.close()


def db_exists():
    return os.path.exists(DB_PATH)
