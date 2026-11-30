#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {
  calcConcrete,
  calcDrywall,
  calcRoofing,
  calcCsiBid,
  formatConcreteMarkdown,
  formatDrywallMarkdown,
  formatRoofingMarkdown,
  formatCsiBidMarkdown,
} from '../src/index.mjs';

const VERSION = '1.0.0';

function printHelp() {
  console.log(`construction-takeoff v${VERSION}
Zero-dependency CLI for concrete, drywall, roofing material takeoffs & CSI MasterFormat bid rollups.

USAGE:
  construction-takeoff <command> [options]

COMMANDS:
  concrete   Concrete cubic yards, waste %, 80lb/60lb/40lb bag counts, and rebar grid linear feet
  drywall    Drywall 4x8/4x10/4x12 sheets, joint compound, tape, and fasteners
  roofing    Roofing squares, pitch multiplier, shingle bundles, and underlayment
  bid        CSI MasterFormat bid JSON rollup (subtotal, waste, O&P %, contingency, tax, $/sqft)

COMMON OPTIONS:
  --format <markdown|json>   Output format (default: markdown)
  -o, --output <path>        Write output to file instead of stdout
  -h, --help                 Show help
  -v, --version              Show version

EXAMPLES:
  # Concrete slab 30' x 20' x 4" with 10% waste and 18" OC rebar grid
  construction-takeoff concrete --shape slab --length 30 --width 20 --thickness-in 4 --waste 10 --rebar-spacing 18

  # Concrete footings (120 LF x 24" wide x 12" deep)
  construction-takeoff concrete --shape footing --length 120 --width-in 24 --depth-in 12

  # Concrete columns (8 cylindrical piers, 12" dia x 4' tall)
  construction-takeoff concrete --shape column --diameter-in 12 --height 4 --count 8

  # Drywall for a 20' x 16' x 9' room with 4x12 sheets, 2 doors, 3 windows
  construction-takeoff drywall --length 20 --width 16 --height 9 --sheet 4x12 --doors 2 --windows 3

  # Roofing for 2,200 sq ft footprint on 6/12 pitch with 12% waste
  construction-takeoff roofing --footprint 2200 --pitch 6/12 --waste 12 --ridge-lf 54

  # CSI MasterFormat bid rollup from JSON
  construction-takeoff bid samples/commercial_ti_bid.json --format markdown`);
}

function parseFlags(argv) {
  const flags = {};
  const positionals = [];
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '-h' || token === '--help') {
      flags.help = true;
    } else if (token === '-v' || token === '--version') {
      flags.version = true;
    } else if (token === '-o' || token === '--output') {
      flags.output = argv[++i];
    } else if (token.startsWith('--no-')) {
      flags[token.slice(5)] = false;
    } else if (token.startsWith('--')) {
      const eqIdx = token.indexOf('=');
      if (eqIdx !== -1) {
        flags[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next === undefined || next.startsWith('--')) {
          flags[key] = true;
        } else {
          flags[key] = next;
          i += 1;
        }
      }
    } else {
      positionals.push(token);
    }
  }
  return { flags, positionals };
}

function num(val, fallback) {
  if (val === undefined) return fallback;
  const parsed = Number(val);
  if (!Number.isFinite(parsed)) {
    throw new RangeError(`Expected numeric value, got "${val}"`);
  }
  return parsed;
}

function emitOutput(data, markdownFormatter, flags) {
  const format = (flags.format || 'markdown').toLowerCase();
  if (format !== 'json' && format !== 'markdown') {
    throw new RangeError(`Invalid --format "${format}". Expected "markdown" or "json".`);
  }
  const rendered = format === 'json' ? `${JSON.stringify(data, null, 2)}\n` : `${markdownFormatter(data)}\n`;
  if (flags.output) {
    const outPath = path.resolve(flags.output);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, rendered, 'utf8');
  } else {
    process.stdout.write(rendered);
  }
}

export function runCli(argv = process.argv.slice(2)) {
  if (argv.length === 0 || argv[0] === '-h' || argv[0] === '--help' || argv[0] === 'help') {
    printHelp();
    return 0;
  }
  if (argv[0] === '-v' || argv[0] === '--version') {
    console.log(VERSION);
    return 0;
  }

  const command = argv[0].toLowerCase();
  const { flags, positionals } = parseFlags(argv.slice(1));
  if (flags.help) {
    printHelp();
    return 0;
  }

  try {
    if (command === 'concrete') {
      const res = calcConcrete({
        shape: flags.shape || 'slab',
        lengthFt: num(flags.length ?? flags['length-ft'], undefined),
        widthFt: num(flags.width ?? flags['width-ft'], undefined),
        thicknessIn: num(flags['thickness-in'] ?? flags.thickness, undefined),
        widthIn: num(flags['width-in'], undefined),
        depthIn: num(flags['depth-in'], undefined),
        depthFt: num(flags['depth-ft'], undefined),
        diameterIn: num(flags['diameter-in'] ?? flags.diameter, undefined),
        heightFt: num(flags.height ?? flags['height-ft'], undefined),
        count: num(flags.count, 1),
        wastePct: num(flags.waste ?? flags['waste-pct'], 10),
        rebarSpacingIn: num(flags['rebar-spacing'], 18),
        edgeClearanceIn: num(flags['edge-clearance'], 3),
        rebarLapPct: num(flags['rebar-lap'], 10),
        rebarBarsPerFooting: num(flags['rebar-bars'], 2),
        rebarBarsPerColumn: num(flags['column-bars'], 4),
        pricePerCubicYard: num(flags['price-cy'], null),
      });
      emitOutput(res, formatConcreteMarkdown, flags);
      return 0;
    }

    if (command === 'drywall') {
      const res = calcDrywall({
        areaSqFt: num(flags.area ?? flags['area-sqft'], undefined),
        lengthFt: num(flags.length ?? flags['length-ft'], undefined),
        widthFt: num(flags.width ?? flags['width-ft'], undefined),
        heightFt: num(flags.height ?? flags['height-ft'], 8),
        includeCeiling: flags.ceiling !== false && flags['include-ceiling'] !== false,
        doors: num(flags.doors, 0),
        windows: num(flags.windows, 0),
        openingsSqFt: num(flags['openings-sqft'], 0),
        sheetSize: flags.sheet || flags['sheet-size'] || '4x8',
        wastePct: num(flags.waste ?? flags['waste-pct'], 10),
        finishLevel: num(flags['finish-level'] ?? flags.level, 4),
        pricePerSheet: num(flags['price-sheet'], null),
      });
      emitOutput(res, formatDrywallMarkdown, flags);
      return 0;
    }

    if (command === 'roofing') {
      const res = calcRoofing({
        footprintSqFt: num(flags.footprint ?? flags['footprint-sqft'], undefined),
        lengthFt: num(flags.length ?? flags['length-ft'], undefined),
        widthFt: num(flags.width ?? flags['width-ft'], undefined),
        overhangFt: num(flags.overhang ?? flags['overhang-ft'], 0),
        pitch: flags.pitch ?? '6/12',
        wastePct: num(flags.waste ?? flags['waste-pct'], 10),
        bundlesPerSquare: num(flags['bundles-per-sq'], 3),
        ridgeLengthFt: num(flags['ridge-lf'], null),
        pricePerSquare: num(flags['price-sq'], null),
      });
      emitOutput(res, formatRoofingMarkdown, flags);
      return 0;
    }

    if (command === 'bid') {
      const inputPath = positionals[0] || flags.input;
      if (!inputPath) {
        throw new Error('Missing bid JSON file path. Example: construction-takeoff bid samples/commercial_ti_bid.json');
      }
      const raw = fs.readFileSync(path.resolve(inputPath), 'utf8');
      const payload = JSON.parse(raw);
      if (flags['overhead-pct'] !== undefined) payload.overheadPct = num(flags['overhead-pct']);
      if (flags['profit-pct'] !== undefined) payload.profitPct = num(flags['profit-pct']);
      if (flags['contingency-pct'] !== undefined) payload.contingencyPct = num(flags['contingency-pct']);
      if (flags['tax-pct'] !== undefined) payload.taxPct = num(flags['tax-pct']);
      if (flags['tax-applies-to'] !== undefined) payload.taxAppliesTo = flags['tax-applies-to'];
      if (flags['gross-sqft'] !== undefined) payload.grossSqFt = num(flags['gross-sqft']);

      const res = calcCsiBid(payload);
      emitOutput(res, formatCsiBidMarkdown, flags);
      return 0;
    }

    throw new Error(`Unknown command "${command}". Run "construction-takeoff --help" for usage.`);
  } catch (err) {
    console.error(`Error: ${err.message}`);
    return 1;
  }
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isDirectRun) {
  process.exitCode = runCli();
}
