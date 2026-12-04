import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import {
  analyze,
  guessMapping,
  identity,
  rowStats,
} from "../src/features/import/axio.ts";
import { readSheets } from "../src/features/import/read-sheet.ts";

const path = process.argv[2];
if (!path) throw new Error("Cần cung cấp đường dẫn file mẫu cục bộ.");
const [sheet] = await readSheets(basename(path), await readFile(path));
const mapping = guessMapping(sheet.headers);
const rows = analyze(sheet, mapping);
const keys = rows.map((row) => identity(row.data).nameAddress).filter(Boolean);
const summary = {
  count: rows.length,
  mapped: Object.keys(mapping).length,
  phone: rows.filter((row) => row.data.phone).length,
  zalo: rows.filter((row) => row.data.zalo).length,
  website: rows.filter((row) => row.data.website).length,
  facebook: rows.filter((row) => row.data.facebook).length,
  email: rows.filter((row) => row.data.email).length,
  rating: rows.filter((row) => row.data.rating !== undefined).length,
  coords: rows.filter(
    (row) =>
      row.data.latitude !== undefined && row.data.longitude !== undefined,
  ).length,
  nameAddressDuplicates: keys.length - new Set(keys).size,
};
console.log(summary);
console.log(rowStats(rows));
assert.deepEqual(summary, {
  count: 100,
  mapped: 25,
  phone: 100,
  zalo: 96,
  website: 41,
  facebook: 25,
  email: 9,
  rating: 97,
  coords: 100,
  nameAddressDuplicates: 1,
});
