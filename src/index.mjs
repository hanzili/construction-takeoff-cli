/**
 * construction-takeoff-cli
 * Zero-dependency construction material takeoff & CSI MasterFormat bid estimator.
 */

export const CSI_DIVISIONS = Object.freeze({
  '00': 'Procurement and Contracting Requirements',
  '01': 'General Requirements',
  '02': 'Existing Conditions',
  '03': 'Concrete',
  '04': 'Masonry',
  '05': 'Metals',
  '06': 'Wood, Plastics, and Composites',
  '07': 'Thermal and Moisture Protection',
  '08': 'Openings',
  '09': 'Finishes',
  '10': 'Specialties',
  '11': 'Equipment',
  '12': 'Furnishings',
  '13': 'Special Construction',
  '14': 'Conveying Equipment',
  '21': 'Fire Suppression',
  '22': 'Plumbing',
  '23': 'Heating, Ventilating, and Air Conditioning (HVAC)',
  '25': 'Integrated Automation',
  '26': 'Electrical',
  '27': 'Communications',
  '28': 'Electronic Safety and Security',
  '31': 'Earthwork',
  '32': 'Exterior Improvements',
  '33': 'Utilities',
});

export const DRYWALL_SHEETS = Object.freeze({
  '4x8': { widthFt: 4, lengthFt: 8, areaSqFt: 32 },
  '4x10': { widthFt: 4, lengthFt: 10, areaSqFt: 40 },
  '4x12': { widthFt: 4, lengthFt: 12, areaSqFt: 48 },
});

const JOINT_COMPOUND_GAL_PER_SQFT = Object.freeze({
  3: 0.007,
  4: 0.01,
  5: 0.014,
});

function round(value, decimals = 2) {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function assertPositiveNumber(val, name) {
  if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) {
    throw new RangeError(`${name} must be a positive finite number`);
  }
}

function assertNonNegativeNumber(val, name) {
  if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) {
    throw new RangeError(`${name} must be a non-negative finite number`);
  }
}

function fmtMoney(val) {
  const sign = val < 0 ? '-' : '';
  return `${sign}$${Math.abs(val).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Parse a roof pitch string ("6/12", "6:12", "6") or numeric rise per 12 into
 * { rise, run: 12, label, multiplier, angleDeg }.
 */
export function parseRoofPitch(pitch) {
  let rise;
  if (typeof pitch === 'number') {
    rise = pitch;
  } else if (typeof pitch === 'string') {
    const trimmed = pitch.trim();
    const match = trimmed.match(/^(\d+(?:\.\d+)?)\s*(?:[/:]\s*(\d+(?:\.\d+)?))?$/);
    if (!match) {
      throw new RangeError(`Invalid roof pitch "${pitch}". Expected formats like "6/12", "8:12", or 6.`);
    }
    const rawRise = Number(match[1]);
    const rawRun = match[2] !== undefined ? Number(match[2]) : 12;
    if (rawRun <= 0) {
      throw new RangeError(`Roof pitch run must be > 0 (got "${pitch}").`);
    }
    rise = (rawRise / rawRun) * 12;
  } else {
    throw new RangeError('pitch must be a string (e.g. "6/12") or number');
  }

  assertNonNegativeNumber(rise, 'pitch rise');
  const multiplier = Math.sqrt(1 + (rise / 12) ** 2);
  const angleDeg = (Math.atan(rise / 12) * 180) / Math.PI;
  return {
    rise: round(rise, 2),
    run: 12,
    label: `${round(rise, 2)}/12`,
    multiplier: round(multiplier, 4),
    exactMultiplier: multiplier,
    angleDeg: round(angleDeg, 2),
  };
}

/**
 * Calculate concrete volume (cubic feet / cubic yards), pre-mixed bag counts
 * (80 lb / 60 lb / 40 lb), and rebar linear feet + 20-ft stick counts for
 * slabs, continuous footings, or cylindrical columns.
 */
export function calcConcrete(options) {
  const {
    shape = 'slab',
    lengthFt,
    widthFt,
    thicknessIn,
    widthIn,
    depthIn,
    depthFt,
    diameterIn,
    heightFt,
    count = 1,
    wastePct = 10,
    rebarSpacingIn = 18,
    edgeClearanceIn = 3,
    rebarLapPct = 10,
    rebarBarsPerFooting = 2,
    rebarBarsPerColumn = 4,
    pricePerCubicYard = null,
  } = options || {};

  assertNonNegativeNumber(wastePct, 'wastePct');
  assertPositiveNumber(count, 'count');
  assertNonNegativeNumber(rebarLapPct, 'rebarLapPct');

  let cubicFeetRaw = 0;
  let rebarLinearFeetRaw = 0;
  let rebarDetails = {};

  if (shape === 'slab') {
    assertPositiveNumber(lengthFt, 'lengthFt');
    assertPositiveNumber(widthFt, 'widthFt');
    assertPositiveNumber(thicknessIn, 'thicknessIn');

    const singleCuFt = lengthFt * widthFt * (thicknessIn / 12);
    cubicFeetRaw = singleCuFt * count;

    if (rebarSpacingIn > 0) {
      assertNonNegativeNumber(edgeClearanceIn, 'edgeClearanceIn');
      const clearanceFt = edgeClearanceIn / 12;
      const effLength = Math.max(0, lengthFt - 2 * clearanceFt);
      const effWidth = Math.max(0, widthFt - 2 * clearanceFt);
      const spacingFt = rebarSpacingIn / 12;

      const barsAlongLength = effWidth > 0 ? Math.floor(effWidth / spacingFt) + 1 : 0;
      const barsAlongWidth = effLength > 0 ? Math.floor(effLength / spacingFt) + 1 : 0;
      const singleRebarLf = barsAlongLength * effLength + barsAlongWidth * effWidth;
      rebarLinearFeetRaw = singleRebarLf * count;
      rebarDetails = {
        gridSpacingIn: rebarSpacingIn,
        edgeClearanceIn,
        barsAlongLength: barsAlongLength * count,
        barsAlongWidth: barsAlongWidth * count,
      };
    }
  } else if (shape === 'footing') {
    assertPositiveNumber(lengthFt, 'lengthFt');
    const resolvedWidthFt = widthIn !== undefined ? widthIn / 12 : widthFt;
    const resolvedDepthFt =
      depthIn !== undefined
        ? depthIn / 12
        : thicknessIn !== undefined
          ? thicknessIn / 12
          : depthFt;

    assertPositiveNumber(resolvedWidthFt, 'width (widthIn or widthFt)');
    assertPositiveNumber(resolvedDepthFt, 'depth (depthIn, thicknessIn, or depthFt)');

    cubicFeetRaw = lengthFt * resolvedWidthFt * resolvedDepthFt * count;
    rebarLinearFeetRaw = lengthFt * rebarBarsPerFooting * count;
    rebarDetails = {
      continuousBars: rebarBarsPerFooting,
      lengthFt,
    };
  } else if (shape === 'column') {
    assertPositiveNumber(diameterIn, 'diameterIn');
    assertPositiveNumber(heightFt, 'heightFt');

    const radiusFt = diameterIn / 24;
    cubicFeetRaw = Math.PI * radiusFt * radiusFt * heightFt * count;
    rebarLinearFeetRaw = heightFt * rebarBarsPerColumn * count;
    rebarDetails = {
      verticalBarsPerColumn: rebarBarsPerColumn,
      heightFt,
    };
  } else {
    throw new RangeError(`Unsupported concrete shape "${shape}". Expected "slab", "footing", or "column".`);
  }

  const cubicYardsRaw = cubicFeetRaw / 27;
  const wasteFactor = 1 + wastePct / 100;
  const cubicFeetWithWaste = cubicFeetRaw * wasteFactor;
  const cubicYardsWithWaste = cubicYardsRaw * wasteFactor;
  // Standard ready-mix concrete trucks order in 0.25 CY increments
  const orderCubicYards = Math.ceil(cubicYardsWithWaste * 4) / 4;

  // Standard dry pre-mixed bag yields: 80lb = 0.60 ft³, 60lb = 0.45 ft³, 40lb = 0.30 ft³
  const bags80lb = Math.ceil(cubicFeetWithWaste / 0.6);
  const bags60lb = Math.ceil(cubicFeetWithWaste / 0.45);
  const bags40lb = Math.ceil(cubicFeetWithWaste / 0.3);

  const rebarLinearFeetWithLap = rebarLinearFeetRaw * (1 + rebarLapPct / 100);
  const rebarSticks20ft = Math.ceil(rebarLinearFeetWithLap / 20);

  const result = {
    shape,
    count,
    wastePct,
    cubicFeetRaw: round(cubicFeetRaw, 2),
    cubicFeetWithWaste: round(cubicFeetWithWaste, 2),
    cubicYardsRaw: round(cubicYardsRaw, 3),
    cubicYardsWithWaste: round(cubicYardsWithWaste, 3),
    orderCubicYards: round(orderCubicYards, 2),
    bags: {
      bags80lb,
      bags60lb,
      bags40lb,
    },
    rebar: {
      linearFeetRaw: round(rebarLinearFeetRaw, 1),
      lapPct: rebarLapPct,
      linearFeetWithLap: round(rebarLinearFeetWithLap, 1),
      sticks20ft: rebarSticks20ft,
      ...rebarDetails,
    },
  };

  if (pricePerCubicYard !== null && pricePerCubicYard !== undefined) {
    assertNonNegativeNumber(pricePerCubicYard, 'pricePerCubicYard');
    result.estimatedConcreteCost = round(orderCubicYards * pricePerCubicYard, 2);
  }

  return result;
}

/**
 * Estimate drywall sheets (4x8, 4x10, 4x12), joint compound (gallons & 5-gal pails),
 * paper/mesh joint tape, and screws from either explicit square footage or room dimensions.
 */
export function calcDrywall(options) {
  const {
    areaSqFt,
    lengthFt,
    widthFt,
    heightFt = 8,
    includeCeiling = true,
    doors = 0,
    windows = 0,
    openingsSqFt = 0,
    sheetSize = '4x8',
    wastePct = 10,
    finishLevel = 4,
    pricePerSheet = null,
  } = options || {};

  const sheetSpec = DRYWALL_SHEETS[sheetSize];
  if (!sheetSpec) {
    throw new RangeError(`Unsupported sheetSize "${sheetSize}". Expected one of: ${Object.keys(DRYWALL_SHEETS).join(', ')}`);
  }
  assertNonNegativeNumber(wastePct, 'wastePct');
  const compoundRate = JOINT_COMPOUND_GAL_PER_SQFT[finishLevel];
  if (!compoundRate) {
    throw new RangeError(`Unsupported finishLevel ${finishLevel}. Expected 3, 4, or 5.`);
  }

  let wallAreaSqFt = 0;
  let ceilingAreaSqFt = 0;
  let grossAreaSqFt = 0;
  let deductionsSqFt = 0;

  if (areaSqFt !== undefined && areaSqFt !== null) {
    assertPositiveNumber(areaSqFt, 'areaSqFt');
    grossAreaSqFt = areaSqFt;
    assertNonNegativeNumber(openingsSqFt, 'openingsSqFt');
    deductionsSqFt = openingsSqFt + doors * 21 + windows * 15;
  } else {
    assertPositiveNumber(lengthFt, 'lengthFt');
    assertPositiveNumber(widthFt, 'widthFt');
    assertPositiveNumber(heightFt, 'heightFt');
    assertNonNegativeNumber(doors, 'doors');
    assertNonNegativeNumber(windows, 'windows');
    assertNonNegativeNumber(openingsSqFt, 'openingsSqFt');

    wallAreaSqFt = 2 * (lengthFt + widthFt) * heightFt;
    ceilingAreaSqFt = includeCeiling ? lengthFt * widthFt : 0;
    grossAreaSqFt = wallAreaSqFt + ceilingAreaSqFt;
    deductionsSqFt = doors * 21 + windows * 15 + openingsSqFt;
  }

  const netAreaSqFt = Math.max(0, grossAreaSqFt - deductionsSqFt);
  const areaWithWasteSqFt = netAreaSqFt * (1 + wastePct / 100);
  const sheets = Math.ceil(areaWithWasteSqFt / sheetSpec.areaSqFt);
  const totalBoardSqFt = sheets * sheetSpec.areaSqFt;

  // Joint compound: USG field benchmarks (Level 3: 0.007, Level 4: 0.010, Level 5: 0.014 gal/sqft)
  const jointCompoundGallons = round(netAreaSqFt * compoundRate, 2);
  const jointCompoundPails5Gal = Math.ceil(jointCompoundGallons / 5);

  // Paper/mesh tape: ~0.37 LF per sq ft of drywall (370 LF per 1,000 sq ft)
  const tapeLinearFeet = Math.ceil(netAreaSqFt * 0.37);
  const tapeRolls250ft = Math.ceil(tapeLinearFeet / 250);

  // Screws: ~1.05 screws per sq ft (~300 1-1/4" drywall screws per lb)
  const screwsCount = Math.ceil(netAreaSqFt * 1.05);
  const screwsLbs = Math.ceil(screwsCount / 300);

  const result = {
    sheetSize,
    sheetAreaSqFt: sheetSpec.areaSqFt,
    finishLevel,
    wastePct,
    wallAreaSqFt: round(wallAreaSqFt, 2),
    ceilingAreaSqFt: round(ceilingAreaSqFt, 2),
    grossAreaSqFt: round(grossAreaSqFt, 2),
    deductionsSqFt: round(deductionsSqFt, 2),
    netAreaSqFt: round(netAreaSqFt, 2),
    areaWithWasteSqFt: round(areaWithWasteSqFt, 2),
    sheets,
    totalBoardSqFt,
    jointCompound: {
      gallons: jointCompoundGallons,
      pails5Gal: jointCompoundPails5Gal,
    },
    tape: {
      linearFeet: tapeLinearFeet,
      rolls250ft: tapeRolls250ft,
    },
    fasteners: {
      screwsCount,
      screwsLbs,
    },
  };

  if (pricePerSheet !== null && pricePerSheet !== undefined) {
    assertNonNegativeNumber(pricePerSheet, 'pricePerSheet');
    result.estimatedBoardCost = round(sheets * pricePerSheet, 2);
  }

  return result;
}

/**
 * Estimate roofing squares, shingle bundles, underlayment rolls, and ridge/drip edge
 * quantities using exact pitch multiplier trigonometry.
 */
export function calcRoofing(options) {
  const {
    footprintSqFt,
    lengthFt,
    widthFt,
    overhangFt = 0,
    pitch = '6/12',
    wastePct = 10,
    bundlesPerSquare = 3,
    ridgeLengthFt = null,
    pricePerSquare = null,
  } = options || {};

  assertNonNegativeNumber(wastePct, 'wastePct');
  assertPositiveNumber(bundlesPerSquare, 'bundlesPerSquare');
  assertNonNegativeNumber(overhangFt, 'overhangFt');

  let resolvedFootprintSqFt;
  let perimeterFt = null;
  if (footprintSqFt !== undefined && footprintSqFt !== null) {
    assertPositiveNumber(footprintSqFt, 'footprintSqFt');
    resolvedFootprintSqFt = footprintSqFt;
  } else {
    assertPositiveNumber(lengthFt, 'lengthFt');
    assertPositiveNumber(widthFt, 'widthFt');
    const effLength = lengthFt + 2 * overhangFt;
    const effWidth = widthFt + 2 * overhangFt;
    resolvedFootprintSqFt = effLength * effWidth;
    perimeterFt = 2 * (effLength + effWidth);
  }

  const pitchInfo = parseRoofPitch(pitch);
  const slopedAreaSqFt = resolvedFootprintSqFt * pitchInfo.exactMultiplier;
  const areaWithWasteSqFt = slopedAreaSqFt * (1 + wastePct / 100);
  const squaresRaw = slopedAreaSqFt / 100;
  const squaresWithWaste = areaWithWasteSqFt / 100;
  const bundles = Math.ceil(squaresWithWaste * bundlesPerSquare);

  // Underlayment: synthetic roll ~10 squares (1,000 sqft); #30 asphalt felt ~2 squares (200 sqft)
  const syntheticUnderlaymentRolls = Math.ceil(squaresWithWaste / 10);
  const felt30Rolls = Math.ceil(squaresWithWaste / 2);

  const result = {
    footprintSqFt: round(resolvedFootprintSqFt, 2),
    pitch: pitchInfo.label,
    pitchMultiplier: pitchInfo.multiplier,
    pitchAngleDeg: pitchInfo.angleDeg,
    wastePct,
    bundlesPerSquare,
    slopedAreaSqFt: round(slopedAreaSqFt, 2),
    areaWithWasteSqFt: round(areaWithWasteSqFt, 2),
    squaresRaw: round(squaresRaw, 2),
    squaresWithWaste: round(squaresWithWaste, 2),
    orderSquares: round(Math.ceil(squaresWithWaste * 3) / 3, 2),
    bundles,
    underlayment: {
      syntheticRolls10Sq: syntheticUnderlaymentRolls,
      felt30Rolls2Sq: felt30Rolls,
    },
  };

  if (perimeterFt !== null) {
    result.dripEdgeSticks10ft = Math.ceil((perimeterFt * 1.05) / 10);
  }

  if (ridgeLengthFt !== null && ridgeLengthFt !== undefined) {
    assertNonNegativeNumber(ridgeLengthFt, 'ridgeLengthFt');
    // Standard ridge cap bundle covers ~30 linear feet
    result.ridgeCapBundles = Math.ceil(ridgeLengthFt / 30);
  }

  if (pricePerSquare !== null && pricePerSquare !== undefined) {
    assertNonNegativeNumber(pricePerSquare, 'pricePerSquare');
    result.estimatedMaterialCost = round((bundles / bundlesPerSquare) * pricePerSquare, 2);
  }

  return result;
}

/**
 * Roll up a CSI MasterFormat bid JSON into per-division totals, waste, overhead & profit,
 * contingency, sales tax, grand total, and $/sqft.
 */
export function calcCsiBid(bidInput) {
  if (!bidInput || typeof bidInput !== 'object') {
    throw new TypeError('bidInput must be an object');
  }
  if (!Array.isArray(bidInput.items) || bidInput.items.length === 0) {
    throw new RangeError('bidInput.items must be a non-empty array');
  }

  const projectName = bidInput.projectName || 'Untitled Construction Estimate';
  const projectCode = bidInput.projectCode || null;
  const grossSqFt = bidInput.grossSqFt ?? null;
  const overheadPct = bidInput.overheadPct ?? 10;
  const profitPct = bidInput.profitPct ?? 10;
  const contingencyPct = bidInput.contingencyPct ?? 5;
  const taxPct = bidInput.taxPct ?? 0;
  const taxAppliesTo = bidInput.taxAppliesTo || 'material';
  const compoundProfit = Boolean(bidInput.compoundProfit);

  if (grossSqFt !== null) assertPositiveNumber(grossSqFt, 'grossSqFt');
  assertNonNegativeNumber(overheadPct, 'overheadPct');
  assertNonNegativeNumber(profitPct, 'profitPct');
  assertNonNegativeNumber(contingencyPct, 'contingencyPct');
  assertNonNegativeNumber(taxPct, 'taxPct');
  if (!['material', 'direct', 'all'].includes(taxAppliesTo)) {
    throw new RangeError(`taxAppliesTo must be "material", "direct", or "all" (got "${taxAppliesTo}")`);
  }

  const divisionMap = new Map();
  const normalizedItems = [];

  let totalMaterialBase = 0;
  let totalWaste = 0;
  let totalLabor = 0;
  let totalEquipment = 0;

  for (let i = 0; i < bidInput.items.length; i += 1) {
    const item = bidInput.items[i];
    const csiRaw = String(item.csi || '01 00 00').trim();
    const divMatch = csiRaw.match(/^(\d{2})/);
    const divisionCode = divMatch ? divMatch[1] : '01';
    const divisionName = CSI_DIVISIONS[divisionCode] || `Division ${divisionCode}`;

    const quantity = Number(item.quantity ?? 0);
    const wastePct = Number(item.wastePct ?? 0);
    assertNonNegativeNumber(quantity, `items[${i}].quantity`);
    assertNonNegativeNumber(wastePct, `items[${i}].wastePct`);

    const hasSplitCosts =
      item.materialUnitCost !== undefined ||
      item.laborUnitCost !== undefined ||
      item.equipmentUnitCost !== undefined;

    const materialUnitCost = hasSplitCosts ? Number(item.materialUnitCost ?? 0) : Number(item.unitCost ?? 0);
    const laborUnitCost = hasSplitCosts ? Number(item.laborUnitCost ?? 0) : 0;
    const equipmentUnitCost = hasSplitCosts ? Number(item.equipmentUnitCost ?? 0) : 0;

    assertNonNegativeNumber(materialUnitCost, `items[${i}].materialUnitCost`);
    assertNonNegativeNumber(laborUnitCost, `items[${i}].laborUnitCost`);
    assertNonNegativeNumber(equipmentUnitCost, `items[${i}].equipmentUnitCost`);

    const materialBase = quantity * materialUnitCost;
    const wasteCost = materialBase * (wastePct / 100);
    const materialWithWaste = materialBase + wasteCost;
    const laborCost = quantity * laborUnitCost;
    const equipmentCost = quantity * equipmentUnitCost;
    const lineDirectTotal = materialWithWaste + laborCost + equipmentCost;

    totalMaterialBase += materialBase;
    totalWaste += wasteCost;
    totalLabor += laborCost;
    totalEquipment += equipmentCost;

    const normalized = {
      csi: csiRaw,
      divisionCode,
      divisionName,
      description: item.description || `Line Item ${i + 1}`,
      quantity,
      unit: item.unit || 'EA',
      wastePct,
      materialBase: round(materialBase, 2),
      wasteCost: round(wasteCost, 2),
      laborCost: round(laborCost, 2),
      equipmentCost: round(equipmentCost, 2),
      directTotal: round(lineDirectTotal, 2),
    };
    normalizedItems.push(normalized);

    if (!divisionMap.has(divisionCode)) {
      divisionMap.set(divisionCode, {
        divisionCode,
        divisionName,
        itemCount: 0,
        materialBase: 0,
        wasteCost: 0,
        laborCost: 0,
        equipmentCost: 0,
        directTotal: 0,
      });
    }
    const bucket = divisionMap.get(divisionCode);
    bucket.itemCount += 1;
    bucket.materialBase += materialBase;
    bucket.wasteCost += wasteCost;
    bucket.laborCost += laborCost;
    bucket.equipmentCost += equipmentCost;
    bucket.directTotal += lineDirectTotal;
  }

  const directSubtotal = round(totalMaterialBase + totalLabor + totalEquipment, 2);
  const roundedWaste = round(totalWaste, 2);
  const directCostWithWaste = round(directSubtotal + roundedWaste, 2);
  const materialWithWasteTotal = round(totalMaterialBase + totalWaste, 2);

  const overhead = round(directCostWithWaste * (overheadPct / 100), 2);
  const profitBase = compoundProfit ? round(directCostWithWaste + overhead, 2) : directCostWithWaste;
  const profit = round(profitBase * (profitPct / 100), 2);
  const contingency = round(directCostWithWaste * (contingencyPct / 100), 2);

  const subtotalBeforeTax = round(directCostWithWaste + overhead + profit + contingency, 2);
  let taxableBase = materialWithWasteTotal;
  if (taxAppliesTo === 'direct') taxableBase = directCostWithWaste;
  if (taxAppliesTo === 'all') taxableBase = subtotalBeforeTax;

  const tax = round(taxableBase * (taxPct / 100), 2);
  const grandTotal = round(subtotalBeforeTax + tax, 2);
  const costPerSqFt = grossSqFt ? grandTotal / grossSqFt : null;

  const divisions = Array.from(divisionMap.values())
    .sort((a, b) => a.divisionCode.localeCompare(b.divisionCode))
    .map((d) => ({
      divisionCode: d.divisionCode,
      divisionName: d.divisionName,
      itemCount: d.itemCount,
      materialBase: round(d.materialBase, 2),
      wasteCost: round(d.wasteCost, 2),
      laborCost: round(d.laborCost, 2),
      equipmentCost: round(d.equipmentCost, 2),
      directTotal: round(d.directTotal, 2),
      shareOfDirectPct: directCostWithWaste > 0 ? round((d.directTotal / directCostWithWaste) * 100, 2) : 0,
      costPerSqFt: grossSqFt ? round(d.directTotal / grossSqFt, 2) : null,
    }));

  return {
    projectName,
    projectCode,
    grossSqFt,
    rates: {
      overheadPct,
      profitPct,
      contingencyPct,
      taxPct,
      taxAppliesTo,
      compoundProfit,
    },
    divisions,
    items: normalizedItems,
    summary: {
      materialBase: round(totalMaterialBase, 2),
      waste: roundedWaste,
      labor: round(totalLabor, 2),
      equipment: round(totalEquipment, 2),
      directSubtotal,
      directCostWithWaste,
      overhead,
      profit,
      overheadAndProfit: round(overhead + profit, 2),
      contingency,
      subtotalBeforeTax,
      taxableBase: round(taxableBase, 2),
      tax,
      grandTotal,
      costPerSqFt: costPerSqFt !== null ? round(costPerSqFt, 2) : null,
      directCostPerSqFt: grossSqFt ? round(directCostWithWaste / grossSqFt, 2) : null,
    },
  };
}

export function formatConcreteMarkdown(res) {
  const lines = [
    `# Concrete Takeoff (${res.shape.toUpperCase()})`,
    '',
    `| Metric | Value |`,
    `| --- | ---: |`,
    `| Quantity / Count | ${res.count} |`,
    `| Raw Volume | ${res.cubicFeetRaw} ft³ (${res.cubicYardsRaw} CY) |`,
    `| Waste Factor | ${res.wastePct}% |`,
    `| Volume w/ Waste | ${res.cubicFeetWithWaste} ft³ (${res.cubicYardsWithWaste} CY) |`,
    `| Ready-Mix Order (¼ CY step) | **${res.orderCubicYards} CY** |`,
    `| 80 lb Bags (0.60 ft³/bag) | ${res.bags.bags80lb} bags |`,
    `| 60 lb Bags (0.45 ft³/bag) | ${res.bags.bags60lb} bags |`,
    `| 40 lb Bags (0.30 ft³/bag) | ${res.bags.bags40lb} bags |`,
    `| Rebar Linear Feet (raw) | ${res.rebar.linearFeetRaw} LF |`,
    `| Rebar w/ ${res.rebar.lapPct}% Lap/Splice | **${res.rebar.linearFeetWithLap} LF** (${res.rebar.sticks20ft} × 20' sticks) |`,
  ];
  if (res.estimatedConcreteCost !== undefined) {
    lines.push(`| Est. Ready-Mix Cost | **${fmtMoney(res.estimatedConcreteCost)}** |`);
  }
  return lines.join('\n');
}

export function formatDrywallMarkdown(res) {
  const lines = [
    `# Drywall Takeoff (${res.sheetSize} Sheets, Level ${res.finishLevel})`,
    '',
    `| Metric | Value |`,
    `| --- | ---: |`,
    `| Gross Surface Area | ${res.grossAreaSqFt} sq ft |`,
    `| Openings Deduction | ${res.deductionsSqFt} sq ft |`,
    `| Net Surface Area | ${res.netAreaSqFt} sq ft |`,
    `| Area w/ ${res.wastePct}% Waste | ${res.areaWithWasteSqFt} sq ft |`,
    `| ${res.sheetSize} Sheets (${res.sheetAreaSqFt} sq ft ea) | **${res.sheets} sheets** (${res.totalBoardSqFt} sq ft) |`,
    `| Joint Compound (Level ${res.finishLevel}) | ${res.jointCompound.gallons} gal (${res.jointCompound.pails5Gal} × 5-gal pails) |`,
    `| Joint Tape | ${res.tape.linearFeet} LF (${res.tape.rolls250ft} × 250' rolls) |`,
    `| Drywall Screws | ${res.fasteners.screwsCount.toLocaleString('en-US')} (~${res.fasteners.screwsLbs} lbs) |`,
  ];
  if (res.estimatedBoardCost !== undefined) {
    lines.push(`| Est. Drywall Board Cost | **${fmtMoney(res.estimatedBoardCost)}** |`);
  }
  return lines.join('\n');
}

export function formatRoofingMarkdown(res) {
  const lines = [
    `# Roofing Takeoff (${res.pitch} Pitch)`,
    '',
    `| Metric | Value |`,
    `| --- | ---: |`,
    `| Horizontal Footprint | ${res.footprintSqFt} sq ft |`,
    `| Pitch / Multiplier | ${res.pitch} (×${res.pitchMultiplier}, ${res.pitchAngleDeg}°) |`,
    `| Sloped Surface Area | ${res.slopedAreaSqFt} sq ft (${res.squaresRaw} sq) |`,
    `| Area w/ ${res.wastePct}% Waste | ${res.areaWithWasteSqFt} sq ft (**${res.squaresWithWaste} sq**) |`,
    `| Shingle Bundles (${res.bundlesPerSquare}/sq) | **${res.bundles} bundles** |`,
    `| Synthetic Underlayment (10 sq/roll) | ${res.underlayment.syntheticRolls10Sq} rolls |`,
    `| #30 Felt Underlayment (2 sq/roll) | ${res.underlayment.felt30Rolls2Sq} rolls |`,
  ];
  if (res.dripEdgeSticks10ft !== undefined) {
    lines.push(`| Drip Edge (10' sticks) | ${res.dripEdgeSticks10ft} sticks |`);
  }
  if (res.ridgeCapBundles !== undefined) {
    lines.push(`| Ridge Cap Bundles | ${res.ridgeCapBundles} bundles |`);
  }
  if (res.estimatedMaterialCost !== undefined) {
    lines.push(`| Est. Shingle Material Cost | **${fmtMoney(res.estimatedMaterialCost)}** |`);
  }
  return lines.join('\n');
}

export function formatCsiBidMarkdown(res) {
  const lines = [
    `# CSI MasterFormat Bid Summary — ${res.projectName}`,
    '',
    `- **Project Code:** \`${res.projectCode || 'N/A'}\` | **Gross Area:** ${res.grossSqFt ? `${res.grossSqFt.toLocaleString('en-US')} sq ft` : 'N/A'}`,
    `- **Markups:** Overhead ${res.rates.overheadPct}% | Profit ${res.rates.profitPct}% | Contingency ${res.rates.contingencyPct}% | Tax ${res.rates.taxPct}% (${res.rates.taxAppliesTo})`,
    '',
    '## CSI Division Rollup',
    '',
    '| Div | Division Name | Items | Material + Waste | Labor | Equipment | Direct Total | % Direct |',
    '| :---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |',
  ];

  for (const d of res.divisions) {
    lines.push(
      `| \`${d.divisionCode}\` | ${d.divisionName} | ${d.itemCount} | ${fmtMoney(d.materialBase + d.wasteCost)} | ${fmtMoney(d.laborCost)} | ${fmtMoney(d.equipmentCost)} | ${fmtMoney(d.directTotal)} | ${d.shareOfDirectPct.toFixed(1)}% |`,
    );
  }

  lines.push(
    '',
    '## Bid Totals',
    '',
    '| Line | Amount |',
    '| --- | ---: |',
    `| Direct Cost Subtotal (excl. waste) | ${fmtMoney(res.summary.directSubtotal)} |`,
    `| Material Waste Allowance | ${fmtMoney(res.summary.waste)} |`,
    `| **Direct Cost (incl. waste)** | **${fmtMoney(res.summary.directCostWithWaste)}** |`,
    `| Overhead (${res.rates.overheadPct}%) | ${fmtMoney(res.summary.overhead)} |`,
    `| Profit (${res.rates.profitPct}%) | ${fmtMoney(res.summary.profit)} |`,
    `| Contingency (${res.rates.contingencyPct}%) | ${fmtMoney(res.summary.contingency)} |`,
    `| Sales Tax (${res.rates.taxPct}% on ${res.rates.taxAppliesTo}) | ${fmtMoney(res.summary.tax)} |`,
    `| **GRAND TOTAL BID** | **${fmtMoney(res.summary.grandTotal)}** |`,
  );

  if (res.summary.costPerSqFt !== null) {
    lines.push(`| **Unit Price ($ / sq ft)** | **${fmtMoney(res.summary.costPerSqFt)} / sq ft** |`);
  }

  return lines.join('\n');
}
