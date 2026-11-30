# construction-takeoff-cli

A zero-dependency Node.js CLI & ESM library (`construction-takeoff`) for general contractors, estimators, and trade subcontractors to run deterministic material takeoffs (**concrete**, **drywall**, **roofing**) and **CSI MasterFormat bid rollups** locally from the terminal or CI pipelines.

> **Prefer a visual browser-local takeoff & bid sheet GUI (zero cloud uploads)?** Use **[BidTakeoff (`https://bidtakeoff.hanzilla.co`)](https://bidtakeoff.hanzilla.co)**.

## What It Calculates

- **Concrete (`concrete`):**
  - **Slabs**, **continuous footings**, and **cylindrical columns** (with multi-unit `--count`).
  - Raw & waste-adjusted cubic feet / cubic yards plus ready-mix order volume rounded to standard `0.25 CY` truck increments.
  - Dry pre-mixed bag counts: `80 lb` (`0.60 ft³`), `60 lb` (`0.45 ft³`), and `40 lb` (`0.30 ft³`).
  - Rebar linear feet (2-way slab grid w/ edge clearance, continuous footing bars, or vertical column bars), lap/splice allowance, and `20 ft` stick counts.
- **Drywall (`drywall`):**
  - Supports explicit square footage or room dimensions (`length × width × height`), optional ceiling, and door (`21 sq ft`) / window (`15 sq ft`) opening deductions.
  - `4x8` (`32 sq ft`), `4x10` (`40 sq ft`), and `4x12` (`48 sq ft`) sheet counts with waste %.
  - Ready-mix joint compound (USG Level 3 / 4 / 5 finish rates + 5-gallon pails), joint tape (`250 ft` rolls), and drywall screw counts / pounds.
- **Roofing (`roofing`):**
  - Exact pitch multiplier (`√(1 + (rise/12)²)`) and roof slope angle for any pitch (`4/12`, `6/12`, `8:12`, `12/12`, etc.).
  - Sloped surface area, roofing squares (`100 sq ft`), shingle bundles (`3` or `4` bundles/square), synthetic (`10 sq/roll`) & `#30` felt (`2 sq/roll`) underlayment, drip edge sticks, and ridge cap bundles.
- **CSI MasterFormat Bid Rollup (`bid`):**
  - Ingests structured bid JSON with 2-digit CSI MasterFormat division mapping (`01`–`33`).
  - Computes per-division and project-level **Direct Subtotal**, **Material Waste**, **Overhead & Profit (O&P %)**, **Contingency %**, **Sales Tax** (`material`, `direct`, or `all`), **Grand Total**, and **`$ / sq ft`** with exact cent-level reconciliation.

## Quick Usage

Requires Node.js `>= 18.0.0` (no `npm install` needed).

```bash
# 1. Concrete slab: 30' x 20' x 4" thick, 10% waste, 18" OC rebar grid, $170/CY
node bin/cli.mjs concrete --shape slab --length 30 --width 20 --thickness-in 4 --waste 10 --rebar-spacing 18 --price-cy 170

# 2. Continuous concrete footing: 120 LF x 24" wide x 12" deep
node bin/cli.mjs concrete --shape footing --length 120 --width-in 24 --depth-in 12 --rebar-bars 2

# 3. Cylindrical concrete columns: 8 piers, 12" diameter x 4' tall
node bin/cli.mjs concrete --shape column --diameter-in 12 --height 4 --count 8

# 4. Drywall takeoff: 20' x 16' x 9' room, 4x12 sheets, 2 doors, 3 windows, Level 4 finish
node bin/cli.mjs drywall --length 20 --width 16 --height 9 --sheet 4x12 --doors 2 --windows 3 --finish-level 4

# 5. Roofing takeoff: 2,200 sq ft footprint, 6/12 pitch, 12% waste, 54 LF ridge
node bin/cli.mjs roofing --footprint 2200 --pitch 6/12 --waste 12 --ridge-lf 54 --price-sq 145

# 6. CSI MasterFormat bid rollup (Markdown or JSON)
node bin/cli.mjs bid samples/commercial_ti_bid.json
node bin/cli.mjs bid samples/commercial_ti_bid.json --format json -o out/bid_rollup.json
```

### Sample Output (`bid`)

```markdown
# CSI MasterFormat Bid Summary — Cedar Creek Retail Shell & TI

- **Project Code:** `CC-TI-2026-08` | **Gross Area:** 2,400 sq ft
- **Markups:** Overhead 10% | Profit 8% | Contingency 5% | Tax 8.25% (material)

## CSI Division Rollup

| Div | Division Name | Items | Material + Waste | Labor | Equipment | Direct Total | % Direct |
| :---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `01` | General Requirements | 1 | $1,800.00 | $2,400.00 | $1,200.00 | $5,400.00 | 7.4% |
| `03` | Concrete | 1 | $3,465.00 | $1,710.00 | $630.00 | $5,805.00 | 8.0% |
| `06` | Wood, Plastics, and Composites | 1 | $1,720.32 | $1,984.00 | $0.00 | $3,704.32 | 5.1% |
| `07` | Thermal and Moisture Protection | 1 | $5,082.00 | $5,320.00 | $700.00 | $11,102.00 | 15.2% |
| `09` | Finishes | 2 | $7,284.00 | $13,440.00 | $720.00 | $21,444.00 | 29.4% |
| `26` | Electrical | 1 | $10,584.00 | $13,920.00 | $960.00 | $25,464.00 | 34.9% |

## Bid Totals

| Line | Amount |
| --- | ---: |
| Direct Cost Subtotal (excl. waste) | $70,890.00 |
| Material Waste Allowance | $2,029.32 |
| **Direct Cost (incl. waste)** | **$72,919.32** |
| Overhead (10%) | $7,291.93 |
| Profit (8%) | $5,833.55 |
| Contingency (5%) | $3,645.97 |
| Sales Tax (8.25% on material) | $2,469.66 |
| **GRAND TOTAL BID** | **$92,160.43** |
| **Unit Price ($ / sq ft)** | **$38.40 / sq ft** |
```

## Formulas Reference

| Trade | Formula |
| --- | --- |
| Concrete Slab Volume | $\text{CY} = \frac{L_{\text{ft}} \times W_{\text{ft}} \times (T_{\text{in}} / 12)}{27} \times (1 + \text{waste})$ |
| Concrete Column Volume | $\text{CY} = \frac{\pi (D_{\text{in}} / 24)^2 \times H_{\text{ft}} \times N}{27} \times (1 + \text{waste})$ |
| Pre-Mix Bags | `80 lb`: `ceil(ft³ / 0.60)`, `60 lb`: `ceil(ft³ / 0.45)`, `40 lb`: `ceil(ft³ / 0.30)` |
| Slab Rebar Grid | `bars_L = floor((W - 2c)/s) + 1`, `bars_W = floor((L - 2c)/s) + 1`, `LF = (bars_L·L_eff + bars_W·W_eff)·(1 + lap)` |
| Drywall Sheets | `ceil(netArea × (1 + waste) / sheetArea)` (`4x8 = 32`, `4x10 = 40`, `4x12 = 48 sq ft`) |
| Drywall Compound | Level 3: `0.007`, Level 4: `0.010`, Level 5: `0.014 gal/sq ft`; Tape: `0.37 LF/sq ft` |
| Roof Pitch Multiplier | $M = \sqrt{1 + (\text{rise}/12)^2}$; `Squares = (footprint × M × (1 + waste)) / 100` |
| Bid Grand Total | `DirectWithWaste + Overhead + Profit + Contingency + SalesTax` |

## Programmatic Library API

```js
import {
  calcConcrete,
  calcDrywall,
  calcRoofing,
  calcCsiBid,
  parseRoofPitch,
} from './src/index.mjs';

const slab = calcConcrete({ shape: 'slab', lengthFt: 30, widthFt: 20, thicknessIn: 4, wastePct: 10 });
const drywall = calcDrywall({ lengthFt: 20, widthFt: 16, heightFt: 9, sheetSize: '4x12', doors: 2 });
const roof = calcRoofing({ footprintSqFt: 2200, pitch: '6/12', wastePct: 12 });
const bid = calcCsiBid({
  projectName: 'Office Buildout',
  grossSqFt: 1500,
  overheadPct: 10,
  profitPct: 10,
  contingencyPct: 5,
  taxPct: 7.5,
  items: [
    { csi: '09 29 00', description: 'Drywall', quantity: 3000, unit: 'SF', materialUnitCost: 0.95, laborUnitCost: 1.65, wastePct: 10 },
  ],
});
```

## Running Tests

```bash
npm test
# or
node --test
```

## License

MIT — see [LICENSE](LICENSE).
