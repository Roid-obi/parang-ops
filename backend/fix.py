import re

with open('prisma/schema.prisma', 'r', encoding='utf-8') as f:
    text = f.read()

# 1. Add REPACKED and RAW to IngredientSourceType
text = re.sub(
    r'enum IngredientSourceType \{\s*PACKED\s*PREPARED\s*\}',
    'enum IngredientSourceType {\n  PACKED\n  PREPARED\n  REPACKED\n  RAW\n}',
    text
)

# 2. Add missing models
missing_models = """
enum PrepIngredientSourceType {
  REPACKED
  RAW
}

enum AdjustmentCategory {
  USAGE
  WASTE
}

enum InventoryItemType {
  RAW
  PACKED
  PREPARED
}

model InventoryAdjustment {
  id                   String               @id @default(uuid())
  category             AdjustmentCategory
  itemType             InventoryItemType    @map("item_type")
  
  rawIngredient        RawIngredient?       @relation(fields: [rawIngredientId], references: [id])
  rawIngredientId      String?              @map("raw_ingredient_id")
  
  packedStock          PackedStock?         @relation(fields: [packedStockId], references: [id])
  packedStockId        String?              @map("packed_stock_id")
  
  preparedIngredient   PreparedIngredient?  @relation(fields: [preparedIngredientId], references: [id])
  preparedIngredientId String?              @map("prepared_ingredient_id")
  
  quantity             Float
  cost                 Int
  reason               String?
  recordedBy           String               @map("recorded_by")
  createdAt            DateTime             @default(now()) @map("created_at")
  updatedAt            DateTime             @updatedAt @map("updated_at")

  @@map("inventory_adjustments")
}
"""
if 'model InventoryAdjustment {' not in text:
    text += missing_models

with open('prisma/schema.prisma', 'w', encoding='utf-8') as f:
    f.write(text)
