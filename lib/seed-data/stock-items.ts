import { PRODUCTS, type ProductId } from "@/lib/beverage";
import type { StockCategory, StockUnit } from "@/lib/db/schema";

type DefaultItem = {
  name: string;
  category: StockCategory;
  unit: StockUnit;
  purchaseUnit: string;
  unitSize: number;
  product?: ProductId;
};

const spirit = (id: ProductId): DefaultItem => ({
  name: PRODUCTS[id].name.includes(",") ? PRODUCTS[id].name : `${PRODUCTS[id].name}, ${PRODUCTS[id].short}`,
  category: "SPIRIT",
  unit: "ML",
  purchaseUnit: "bottle",
  unitSize: PRODUCTS[id].volumeMl,
  product: id,
});

/**
 * The starting list, offered once when the tracker is empty. Every size the
 * beverage plans can buy is its own item, so stock can be drawn against a plan
 * bottle for bottle. The chair edits from here.
 */
export const DEFAULT_STOCK_ITEMS: DefaultItem[] = [
  spirit("grain-750"),
  spirit("vodka-1750"),
  spirit("vodka-750"),
  spirit("vodka-375"),
  spirit("rectified-700"),
  { name: "Soda, 2 L", category: "MIXER", unit: "ML", purchaseUnit: "bottle", unitSize: 2_000 },
  { name: "Fruit punch, 2 L", category: "MIXER", unit: "ML", purchaseUnit: "bottle", unitSize: 2_000 },
  { name: "Cups", category: "SUPPLY", unit: "COUNT", purchaseUnit: "cup", unitSize: 1 },
  { name: "Water bottles", category: "SUPPLY", unit: "COUNT", purchaseUnit: "bottle", unitSize: 1 },
  { name: "Ice", category: "SUPPLY", unit: "COUNT", purchaseUnit: "bag", unitSize: 1 },
  { name: "Wristbands", category: "SUPPLY", unit: "COUNT", purchaseUnit: "wristband", unitSize: 1 },
  { name: "Green tape", category: "SUPPLY", unit: "COUNT", purchaseUnit: "roll", unitSize: 1 },
  { name: "Markers", category: "SUPPLY", unit: "COUNT", purchaseUnit: "marker", unitSize: 1 },
];
