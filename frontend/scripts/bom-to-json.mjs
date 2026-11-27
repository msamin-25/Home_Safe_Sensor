// Convert hardware/bom.csv → src/features/hardware/bom.json (used by the hardware explorer and economics).
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const csv = readFileSync(join(here, '../../hardware/bom.csv'), 'utf8').trim();

function parseLine(line) {
  const out = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

const [header, ...lines] = csv.split('\n');
const keys = parseLine(header);
const rows = lines.map((l) => {
  const v = parseLine(l);
  const r = Object.fromEntries(keys.map((k, i) => [k, v[i]]));
  return {
    id: r.part_id, part: r.part, category: r.category, function: r.function, qty: Number(r.qty), supplier: r.supplier_example,
    cad: { 1: Number(r.unit_cad_1), 100: Number(r.unit_cad_100), 1000: Number(r.unit_cad_1000), 10000: Number(r.unit_cad_10000) },
    explorerPart: r.explorer_part, priceStatus: r.price_status, notes: r.notes,
  };
});
writeFileSync(join(here, '../src/features/hardware/bom.json'), JSON.stringify({ source: 'hardware/bom.csv', rows }, null, 1) + '\n');
console.log(`wrote src/features/hardware/bom.json (${rows.length} rows)`);
