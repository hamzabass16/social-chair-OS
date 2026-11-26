# Beverage Management

*This is the example Beverage doc that ships with Social OS. Every product, shop, price and figure in it is invented for the example. Replace it with your own, keeping the table columns and the labelled lines the app reads.*

The app's **Beverage** tab reads this document: the prices below feed its calculator, and `npm run check:beverage` fails if a figure here and the app's maths disagree.

## Summary

- One batch of punch is **10 L at 6.00%**, poured into half cups.
- Size the night from expected guests: guests × servings per guest ÷ 42.28 servings per batch, rounded up.
- Buy at **City Liquor** for a single party. Order the bulk case from **Spirits Direct** only when two parties together need at least the minimum order.
- Kegs carry most of the alcohol on site. The punch is the smaller decision.

## 1\. The batch

| Ingredient | Amount |
| :---- | ----: |
| Grain spirit 190 (95%) | 632 mL |
| Lemon-lime soda | 4 L (2 × 2 L) |
| Fruit punch | 4 L (2 × 2 L) |
| Water | 1.37 L |
| **Total** | **10 L** |

600 mL of alcohol in 10 L is 6.00%. A half cup is 236.5 mL, so one batch pours 42.28 servings, and a half cup holds 0.83 standard drinks (1.66 for a full cup).

Mix the punch and the spirit first and stir, then add the soda slowly. Add ice just before serving.

## 2\. Substituting the spirit

Hold the batch at 10 L and the alcohol at 600 mL. Only the water moves.

| Spirit | ABV | Spirit per batch | Water per batch |
| :---- | ----: | ----: | ----: |
| Grain spirit 190 | 95% | 632 mL | 1.37 L |
| Rectified spirit 76 | 76% | 789 mL | 1.21 L |
| House vodka | 45% | 1,333 mL | 0.67 L |

## 3\. Prices and cost per mL of alcohol

### City Liquor

Regular shelf prices, tax included. Never use a sale price as a default.

| Product | Size | ABV | Alcohol | Price | Cost per mL of alcohol |
| :---- | ----: | ----: | ----: | ----: | ----: |
| House vodka | 1,750 mL | 45% | 787.5 mL | $64.95 | $0.0825 |
| House vodka | 750 mL | 45% | 337.5 mL | $29.95 | $0.0887 |
| House vodka | 375 mL | 45% | 168.75 mL | $16.95 | $0.1004 |
| Rectified spirit 76 | 700 mL | 76% | 532 mL | $44.95 | $0.0845 |

The 1.75 L handle is the rate any bulk order has to beat. Rectified spirit is stocked at flagship stores only.

### Spirits Direct, Grain spirit 190

$39.99 per 750 mL bottle, plus a $0.10 bottle deposit.

**How the total is built.** 13% sales tax is charged on the bottles and on shipping, and rounded separately on each. The deposit and shipping protection are not taxed. Accept shipping protection: it insures a box of glass against loss and breakage for a few dollars.

One bottle, shipped Parcel Expedited for $29.50:

- Shipping protection: $2.99
- Total: $81.62 delivered, $0.1146 per mL of alcohol, 39% dearer than the handle.

Twelve bottles, shipped Freight Ground for $89.00:

- Shipping protection: $14.50
- Total: $658.53 delivered, $54.88 per bottle (one batch each), $0.0770 per mL of alcohol.

The carrier changes with the order size, so shipping does not scale. Quote a real cart before ordering.

### The case against City Liquor

The full case is 6.6% cheaper per mL of alcohol than the handle. A single bottle never is.

### Minimum order

An order beats the handle once it holds at least 0.0921 bottles per dollar of shipping. At $89.00 shipping that is 8.20, so **order at least 9**. For a full 12-bottle order to still win, shipping must stay under **$130.27**.

## 4\. What to buy for one party

|  | One floor, 3 batches | Two floors, 5 batches |
| :---- | :---- | :---- |
| **Alcohol needed** | 3 × 600 = 1,800 mL | 5 × 600 = 3,000 mL |
| **From the bulk case** | 3 bottles · $164.63 | 5 bottles · $274.39 |
| **City Liquor, vodka** | 1 × 1.75 L + 3 × 750 mL = 1,800 mL (100.0%) · **$154.80** | 3 × 1.75 L + 2 × 750 mL = 3,037.5 mL (101.3%) · **$254.75** |
| **City Liquor, rectified spirit (backup)** | 4 bottles = 2,128 mL · $179.80 | 6 bottles = 3,192 mL · $269.70 |

For one party, City Liquor is cheaper than drawing from the case: the case pays off across several parties, not one. The app always buys at least 100% of the alcohol needed, never the nearest amount.

## 5\. Sizing from expected guests

Batches = (approved guests + walk-ins) × servings per guest ÷ 42.28, rounded up. With 320 guests at 0.8 servings each, that is 6.05, so **7 batches**. Servings per guest is a planning figure: replace it with your own once the door counts walk-ins.

## 6\. Mixers

Each batch takes 2 × 2 L of lemon-lime soda and 2 × 2 L of fruit punch. Buy sealed bottles only, and count what is left in the stock tracker after each party.

## 7\. All alcohol on site, two floors

| Source | Volume | Alcohol | Standard drinks |
| :---- | ----: | ----: | ----: |
| 3 kegs, 58.6 L each at 5% | 175.8 L | 8,790 mL | 516 |
| 5 batches of punch | 50 L | 3,000 mL | 176 |
| **Total** | **225.8 L** | **11,790 mL** | **691** |

The kegs carry 75% of the alcohol.

## 8\. Rules

- Half cups, always.
- Punch strength and serving size are posted at the bar.
- Free water at every bar all night.
- No shots, for guests or brothers.
