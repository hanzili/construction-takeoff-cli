import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  calcConcrete,
  calcDrywall,
  calcRoofing,
  calcCsiBid,
  parseRoofPitch,
  formatConcreteMarkdown,
  formatDrywallMarkdown,
  formatRoofingMarkdown,
  formatCsiBidMarkdown,
} from '../src/index.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CLI = path.join(ROOT, 'bin', 'cli.mjs');

describe('calcConcrete', () => {
  it('computes slab cubic yards, waste, bags, and rebar grid linear feet', () => {
    // 30ft x 20ft x 4in = 200 ft³ = 7.407 CY; +10% waste = 220 ft³ = 8.148 CY -> 8.25 CY order
    const res = calcConcrete({
      shape: 'slab',
      lengthFt: 30,
      widthFt: 20,
      thicknessIn: 4,
      wastePct: 10,
      rebarSpacingIn: 18,
      edgeClearanceIn: 3,
      rebarLapPct: 10,
      pricePerCubicYard: 170,
    });

    assert.equal(res.cubicFeetRaw, 200);
    assert.equal(res.cubicYardsRaw, 7.407);
    assert.equal(res.cubicFeetWithWaste, 220);
    assert.equal(res.cubicYardsWithWaste, 8.148);
    assert.equal(res.orderCubicYards, 8.25);
    assert.equal(res.bags.bags80lb, Math.ceil(220 / 0.6)); // 367
    assert.equal(res.bags.bags60lb, Math.ceil(220 / 0.45)); // 489
    assert.equal(res.bags.bags40lb, Math.ceil(220 / 0.3)); // 734

    // Rebar check: effLength = 29.5, effWidth = 19.5, spacing = 1.5
    // barsAlongLength = floor(19.5 / 1.5) + 1 = 14 -> 14 * 29.5 = 413 LF
    // barsAlongWidth = floor(29.5 / 1.5) + 1 = 20 -> 20 * 19.5 = 390 LF
    // total raw = 803 LF; +10% lap = 883.3 LF -> 45 sticks of 20ft
    assert.equal(res.rebar.linearFeetRaw, 803);
    assert.equal(res.rebar.linearFeetWithLap, 883.3);
    assert.equal(res.rebar.sticks20ft, 45);
    assert.equal(res.estimatedConcreteCost, 1402.5);
  });

  it('computes continuous footing volume and longitudinal rebar', () => {
    // 100 LF x 24" wide (2 ft) x 12" deep (1 ft) = 200 ft³
    const res = calcConcrete({
      shape: 'footing',
      lengthFt: 100,
      widthIn: 24,
      depthIn: 12,
      wastePct: 5,
      rebarBarsPerFooting: 3,
      rebarLapPct: 10,
    });
    assert.equal(res.cubicFeetRaw, 200);
    assert.equal(res.cubicFeetWithWaste, 210);
    assert.equal(res.orderCubicYards, 8);
    assert.equal(res.rebar.linearFeetRaw, 300);
    assert.equal(res.rebar.linearFeetWithLap, 330);
    assert.equal(res.rebar.sticks20ft, 17);
  });

  it('computes cylindrical columns with count multiplier', () => {
    // 12" diameter (r = 0.5 ft), height 10 ft, count 4 -> 4 * pi * 0.25 * 10 = 10*pi = 31.4159 ft³
    const res = calcConcrete({
      shape: 'column',
      diameterIn: 12,
      heightFt: 10,
      count: 4,
      wastePct: 0,
      rebarBarsPerColumn: 4,
      rebarLapPct: 0,
    });
    assert.equal(res.cubicFeetRaw, 31.42);
    assert.equal(res.cubicYardsRaw, 1.164);
    assert.equal(res.rebar.linearFeetRaw, 160);
    assert.equal(res.rebar.sticks20ft, 8);
  });

  it('rejects invalid shapes and non-positive dimensions', () => {
    assert.throws(() => calcConcrete({ shape: 'pyramid', lengthFt: 10 }), RangeError);
    assert.throws(() => calcConcrete({ shape: 'slab', lengthFt: -5, widthFt: 10, thicknessIn: 4 }), RangeError);
  });
});

describe('calcDrywall', () => {
  it('computes 4x8 sheets, joint compound, tape, and screws for a room', () => {
    // 20x16x8 room w/ ceiling: walls = 2*(36)*8 = 576, ceiling = 320, gross = 896
    // 2 doors (42) + 2 windows (30) = 72 deduction -> net = 824 sqft
    // +10% waste = 906.4 sqft -> 4x8 (32 sqft) = ceil(28.325) = 29 sheets
    const res = calcDrywall({
      lengthFt: 20,
      widthFt: 16,
      heightFt: 8,
      includeCeiling: true,
      doors: 2,
      windows: 2,
      sheetSize: '4x8',
      wastePct: 10,
      finishLevel: 4,
      pricePerSheet: 15.5,
    });

    assert.equal(res.wallAreaSqFt, 576);
    assert.equal(res.ceilingAreaSqFt, 320);
    assert.equal(res.grossAreaSqFt, 896);
    assert.equal(res.deductionsSqFt, 72);
    assert.equal(res.netAreaSqFt, 824);
    assert.equal(res.sheets, 29);
    assert.equal(res.jointCompound.gallons, 8.24);
    assert.equal(res.jointCompound.pails5Gal, 2);
    assert.equal(res.tape.linearFeet, Math.ceil(824 * 0.37));
    assert.equal(res.estimatedBoardCost, 449.5);
  });

  it('supports explicit area and 4x12 sheets without ceiling', () => {
    const res = calcDrywall({
      areaSqFt: 1200,
      sheetSize: '4x12',
      wastePct: 8,
      finishLevel: 5,
    });
    // 1200 * 1.08 = 1296 / 48 = 27 exact sheets
    assert.equal(res.sheets, 27);
    assert.equal(res.jointCompound.gallons, 16.8);
    assert.equal(res.jointCompound.pails5Gal, 4);
  });

  it('rejects unsupported sheet size or finish level', () => {
    assert.throws(() => calcDrywall({ areaSqFt: 500, sheetSize: '4x16' }), RangeError);
    assert.throws(() => calcDrywall({ areaSqFt: 500, finishLevel: 2 }), RangeError);
  });
});

describe('calcRoofing & parseRoofPitch', () => {
  it('computes accurate pitch multipliers for standard pitches', () => {
    assert.equal(parseRoofPitch('0/12').multiplier, 1);
    assert.equal(parseRoofPitch('4/12').multiplier, 1.0541);
    assert.equal(parseRoofPitch('6/12').multiplier, 1.118);
    assert.equal(parseRoofPitch('8:12').multiplier, 1.2019);
    assert.equal(parseRoofPitch(12).multiplier, 1.4142);
  });

  it('calculates sloped area, roofing squares, shingle bundles, and underlayment', () => {
    // 2000 sqft footprint at 6/12 (x1.1180339887) = 2236.07 sqft
    // +10% waste = 2459.67 sqft = 24.60 squares -> 74 bundles (3/sq)
    const res = calcRoofing({
      footprintSqFt: 2000,
      pitch: '6/12',
      wastePct: 10,
      bundlesPerSquare: 3,
      ridgeLengthFt: 65,
      pricePerSquare: 140,
    });

    assert.equal(res.pitchMultiplier, 1.118);
    assert.equal(res.slopedAreaSqFt, 2236.07);
    assert.equal(res.squaresRaw, 22.36);
    assert.equal(res.squaresWithWaste, 24.6);
    assert.equal(res.bundles, 74);
    assert.equal(res.underlayment.syntheticRolls10Sq, 3);
    assert.equal(res.underlayment.felt30Rolls2Sq, 13);
    assert.equal(res.ridgeCapBundles, 3);
    assert.equal(res.estimatedMaterialCost, 3453.33);
  });

  it('calculates footprint from length, width, and overhang with drip edge', () => {
    // 40x30 with 1ft overhang on each side -> 42x32 = 1344 sqft; perimeter = 148 ft
    const res = calcRoofing({
      lengthFt: 40,
      widthFt: 30,
      overhangFt: 1,
      pitch: '4/12',
      wastePct: 10,
    });
    assert.equal(res.footprintSqFt, 1344);
    assert.equal(res.dripEdgeSticks10ft, Math.ceil((148 * 1.05) / 10)); // 16
  });
});

describe('calcCsiBid', () => {
  it('rolls up CSI divisions with waste, O&P, contingency, material tax, and $/sqft', () => {
    const sample = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'samples', 'commercial_ti_bid.json'), 'utf8'),
    );
    const res = calcCsiBid(sample);

    assert.equal(res.projectName, 'Cedar Creek Retail Shell & TI');
    assert.equal(res.divisions.length, 6); // 01, 03, 06, 07, 09 (2 items merged), 26
    const div09 = res.divisions.find((d) => d.divisionCode === '09');
    assert.equal(div09.itemCount, 2);
    assert.equal(div09.divisionName, 'Finishes');

    // Verify mathematical identities
    const s = res.summary;
    assert.equal(
      Number((s.directSubtotal + s.waste).toFixed(2)),
      s.directCostWithWaste,
    );
    assert.equal(
      Number((s.directCostWithWaste + s.overhead + s.profit + s.contingency).toFixed(2)),
      s.subtotalBeforeTax,
    );
    assert.equal(
      Number((s.subtotalBeforeTax + s.tax).toFixed(2)),
      s.grandTotal,
    );
    assert.equal(
      Number((s.grandTotal / 2400).toFixed(2)),
      s.costPerSqFt,
    );
  });

  it('supports simple unitCost items and taxAppliesTo=all', () => {
    const res = calcCsiBid({
      projectName: 'Simple Garage',
      grossSqFt: 400,
      overheadPct: 10,
      profitPct: 10,
      contingencyPct: 0,
      taxPct: 5,
      taxAppliesTo: 'all',
      items: [
        { csi: '03 30 00', description: 'Slab', quantity: 10, unit: 'CY', unitCost: 200, wastePct: 10 },
      ],
    });
    // materialBase = 2000, waste = 200, directWithWaste = 2200
    // overhead = 220, profit = 220, subtotalBeforeTax = 2640
    // tax (5% of 2640) = 132, grandTotal = 2772, $/sqft = 6.93
    assert.equal(res.summary.directSubtotal, 2000);
    assert.equal(res.summary.waste, 200);
    assert.equal(res.summary.grandTotal, 2772);
    assert.equal(res.summary.costPerSqFt, 6.93);
  });
});

describe('Markdown formatters & CLI integration', () => {
  it('renders markdown tables for all 4 takeoff types', () => {
    assert.match(formatConcreteMarkdown(calcConcrete({ shape: 'slab', lengthFt: 20, widthFt: 20, thicknessIn: 4 })), /Concrete Takeoff/);
    assert.match(formatDrywallMarkdown(calcDrywall({ areaSqFt: 640 })), /Drywall Takeoff/);
    assert.match(formatRoofingMarkdown(calcRoofing({ footprintSqFt: 1500, pitch: '6/12' })), /Roofing Takeoff/);
    const sample = JSON.parse(fs.readFileSync(path.join(ROOT, 'samples', 'commercial_ti_bid.json'), 'utf8'));
    assert.match(formatCsiBidMarkdown(calcCsiBid(sample)), /GRAND TOTAL BID/);
  });

  it('runs CLI subcommands end-to-end with JSON and Markdown output', () => {
    const concreteOut = execFileSync(
      process.execPath,
      [CLI, 'concrete', '--shape', 'slab', '--length', '30', '--width', '20', '--thickness-in', '4', '--format', 'json'],
      { encoding: 'utf8' },
    );
    const parsedConcrete = JSON.parse(concreteOut);
    assert.equal(parsedConcrete.orderCubicYards, 8.25);

    const bidOut = execFileSync(
      process.execPath,
      [CLI, 'bid', path.join(ROOT, 'samples', 'commercial_ti_bid.json'), '--format', 'json'],
      { encoding: 'utf8' },
    );
    const parsedBid = JSON.parse(bidOut);
    assert.equal(parsedBid.divisions.length, 6);
    assert.ok(parsedBid.summary.grandTotal > 0);
  });
});
