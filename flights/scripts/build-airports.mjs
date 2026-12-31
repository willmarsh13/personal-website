// Rebuilds src/data/airports.json from OurAirports (public domain).
// Usage: npm run data            downloads the current file
//        npm run data -- a.csv   uses a local copy
import { readFile, writeFile } from 'node:fs/promises';

const SOURCE = 'https://davidmegginson.github.io/ourairports-data/airports.csv';
const local = process.argv[2];
const csv = local ? await readFile(local, 'utf8') : await (await fetch(SOURCE)).text();

function* rows(text) {
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); yield row; row = []; cell = ''; }
    else cell += c;
  }
}

const it = rows(csv);
const head = it.next().value;
const at = Object.fromEntries(head.map((h, i) => [h, i]));
const rank = { large_airport: 3, medium_airport: 2, small_airport: 1 };
const best = new Map();

for (const r of it) {
  const iata = r[at.iata_code];
  const size = rank[r[at.type]];
  const scheduled = r[at.scheduled_service] === 'yes';
  if (!/^[A-Z]{3}$/.test(iata ?? '') || !size || (size === 1 && !scheduled)) continue;
  const score = size * 2 + (scheduled ? 3 : 0);
  if ((best.get(iata)?.score ?? -1) >= score) continue;
  const icao = r[at.icao_code] || r[at.gps_code] || '';
  best.set(iata, { score, row: [
    iata, /^[A-Z]{4}$/.test(icao) ? icao : '', r[at.name], r[at.municipality], r[at.iso_country],
    +(+r[at.latitude_deg]).toFixed(3), +(+r[at.longitude_deg]).toFixed(3), score,
  ] });
}

const out = [...best.values()].map((v) => v.row).sort((a, b) => (a[0] < b[0] ? -1 : 1));
await writeFile(new URL('../src/data/airports.json', import.meta.url), JSON.stringify(out));
console.log(`${out.length} airports`);
