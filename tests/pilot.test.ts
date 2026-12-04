import assert from "node:assert/strict";
import { test } from "node:test";
import ExcelJS from "exceljs";
import Papa from "papaparse";
import {
  analyze,
  fields,
  guessMapping,
  identity,
  normalizePhone,
  rowStats,
  safeLink,
} from "../src/features/import/axio.ts";
import { readSheets, maxFile } from "../src/features/import/read-sheet.ts";
import { insertOnly } from "../src/features/import/insert-only.ts";
import {
  filtersSchema,
  matchesFilters,
  summarize,
  type Merchant,
} from "../src/features/merchants/catalog.ts";

const headers = Object.values(fields);
const rows = [
  [
    "1",
    "Điểm Mô Phỏng A",
    "Cà phê",
    "Khu A",
    "0900000000",
    "Di động",
    "https://zalo.me/example",
    "",
    "mock@example.invalid",
    "Chưa xác minh",
    "",
    "",
    "4,5",
    "22",
    "https://www.google.com/maps?query_place_id=ChISample",
    "10.1234",
    "106.1234",
    "CMS mô phỏng",
    "Thẻ mô phỏng",
    "https://www.facebook.com/example",
  ],
  [
    "2",
    "Điểm Mô Phỏng B",
    "Cà phê",
    "Khu B",
    "0900000000",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
  ],
  ["3", "Diem Mo Phong A", "Cà phê", "Khu A", "0900000000"],
  [
    "4",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "6",
    "-2",
    "",
    "abc",
    "181",
  ],
];

test("đọc XLSX và CSV, phục hồi 25 cột và ô trống", async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Leads");
  sheet.addRow(headers);
  rows.forEach((row) => sheet.addRow(row));
  const file = await workbook.xlsx.writeBuffer();
  for (const [filename, bytes] of [
    ["demo.xlsx", Buffer.from(file)],
    ["demo.csv", Buffer.from(Papa.unparse([headers, ...rows]))],
  ] as const) {
    const [source] = await readSheets(filename, bytes);
    const mapping = guessMapping(source.headers);
    assert.equal(Object.keys(mapping).length, 25);
    const normalized = analyze(source, mapping);
    assert.equal(normalized[0].data.rating, 4.5);
    assert.equal(normalized[0].data.reviews, 22);
    assert.equal(normalized[1].data.rating, undefined);
    assert.equal(normalized[3].data.name, undefined);
    assert.ok(normalized[3].issues.includes("Thiếu tên doanh nghiệp"));
    assert.ok(normalized[3].issues.includes("Đánh giá không hợp lệ"));
  }
  await assert.rejects(
    readSheets("invalid.xls", Buffer.from("invalid")),
    /XLSX và CSV/,
  );
  await assert.rejects(
    readSheets("invalid.xlsx", Buffer.from("invalid")),
    /ZIP/,
  );
  await assert.rejects(
    readSheets("large.csv", Buffer.alloc(maxFile + 1)),
    /MB/,
  );
  await assert.rejects(
    readSheets("too-many.csv", Buffer.from("Tên\n" + "Mẫu\n".repeat(5001))),
    /giới hạn/,
  );
});

test("mapping linh hoạt, số điện thoại, URL và nghi trùng chi nhánh", async () => {
  assert.deepEqual(guessMapping(["Phone", "Tên cửa hàng", "Instagram"]), {
    phone: 0,
    name: 1,
    instagram: 2,
  });
  const [sheet] = await readSheets(
    "demo.csv",
    Buffer.from(Papa.unparse([headers, ...rows])),
  );
  const mapping = guessMapping(sheet.headers);
  const normalized = analyze(sheet, mapping);
  assert.deepEqual(normalized[1].matches[0].reasons, [
    "Số điện thoại dùng chung",
    "Khác địa chỉ · có thể là chi nhánh",
  ]);
  assert.ok(normalized[2].matches[0].reasons.includes("Tên và địa chỉ"));
  assert.equal(identity(normalized[0].data).place, "ChISample");
  assert.equal(normalizePhone("+84 (90) 000 0000"), "0900000000");
  assert.equal(normalizePhone("0084 90 000 0000"), "0900000000");
  assert.equal(normalizePhone("invalid"), undefined);
  assert.equal(safeLink("javascript:alert(1)", "website"), undefined);
  assert.equal(safeLink("https://zalo.me.example.invalid", "zalo"), undefined);
  assert.throws(() => analyze(sheet, { name: 1, address: 1 }), /một cột nguồn/);
  assert.deepEqual(rowStats(normalized), {
    valid: 1,
    duplicate: 2,
    incomplete: 1,
  });
});

test("ghi import chỉ dùng setOnInsert và không sửa dữ liệu BD", () => {
  const now = new Date(0);
  const op = insertOnly(
    { workspaceId: "sandbox", _id: "merchant" },
    { name: "Dữ liệu nguồn", status: "new" },
    now,
  );
  const saved = {
    name: "Tên do BD chỉnh",
    status: "contacted",
    note: "Ghi chú BD",
  };
  const applied =
    op.updateOne.upsert &&
    Object.keys(op.updateOne.update).every((key) => key === "$setOnInsert")
      ? saved
      : undefined;
  assert.deepEqual(applied, saved);
  assert.deepEqual(op.updateOne.filter, {
    workspaceId: "sandbox",
    _id: "merchant",
  });
  assert.equal(op.updateOne.timestamps, false);
  assert.equal(op.updateOne.update.$setOnInsert.updatedAt, now);
});

test("tìm không dấu, lọc nhiều trường và tính dashboard từ dữ liệu hiện tại", () => {
  const merchant: Merchant = {
    id: "1",
    name: "Điểm Mô Phỏng",
    code: "TEST-1",
    category: "Cà phê",
    area: "Khu A",
    status: "new",
    source: "Axio",
    duplicateReview: true,
    axio: {
      address: "Khu A",
      phone: "0900000000",
      rating: 4.5,
      reviews: 25,
      phoneType: "Di động",
      zalo: "https://zalo.me/example",
    },
  };
  assert.equal(
    matchesFilters(
      merchant,
      filtersSchema.parse({
        q: "diem mo phong",
        rating: "4",
        reviews: "20",
        zalo: "yes",
        facebook: "no",
        phoneType: "Di động",
        source: "Axio",
      }),
    ),
    true,
  );
  assert.equal(
    matchesFilters(
      merchant,
      filtersSchema.parse({ q: "Điểm Mô", category: "Bán lẻ" }),
    ),
    false,
  );
  assert.equal(
    matchesFilters(merchant, filtersSchema.parse({ zalo: "no" })),
    false,
  );
  assert.equal(
    matchesFilters(merchant, filtersSchema.parse({ reviews: "30" })),
    false,
  );
  const dashboard = summarize(
    [merchant],
    [
      {
        id: "1",
        label: "Mô phỏng",
        date: "",
        status: "completed",
        rowCount: 4,
        valid: 1,
        duplicate: 2,
        incomplete: 1,
        imported: 2,
      },
    ],
  );
  assert.deepEqual(
    [
      dashboard.total,
      dashboard.phone,
      dashboard.zalo,
      dashboard.duplicate,
      dashboard.completeness,
    ],
    [1, 1, 1, 1, 100],
  );
  assert.equal(dashboard.ratings[2].count, 1);
  assert.equal(dashboard.duplicateLeads, 2);
  assert.equal(summarize([], []).completeness, 0);
});
