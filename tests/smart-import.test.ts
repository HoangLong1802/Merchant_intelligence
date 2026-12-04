import { test } from "node:test";
import assert from "node:assert/strict";
import {
  classify,
  reuseTemplate,
  summarizeDecisions,
} from "../src/features/import/smart-rules.ts";
import type { ParsedRow } from "../src/features/import/axio.ts";

const row: ParsedRow = {
  number: 2,
  cells: [],
  issues: [],
  data: {
    name: "Mô phỏng",
    rating: 4,
    email: "demo@example.invalid",
    website: "https://new.invalid",
  },
  matches: [{ id: "x", name: "Mô phỏng", reasons: ["Tên và địa chỉ"] }],
};
test("Smart import chỉ bổ sung trường trống và tránh dữ liệu đã xác minh", () => {
  const records = new Map([
    [
      "x",
      {
        id: "x",
        verifiedFields: ["axio.rating"],
        axio: { website: "https://existing.invalid" },
      },
    ],
  ]);
  const result = classify(row, records);
  assert.deepEqual(result.patch, { email: "demo@example.invalid" });
  assert.equal(result.kind, "update");
  assert.equal(result.warnings.length, 1);
  assert.equal(
    classify(row, new Map([["x", { id: "x", verifiedAt: new Date() }]])).kind,
    "exact",
  );
  assert.equal(
    classify(
      {
        ...row,
        matches: [
          { id: "x", name: "Chi nhánh", reasons: ["Số điện thoại dùng chung"] },
        ],
      },
      records,
    ).kind,
    "possible",
  );
  assert.equal(
    classify({ ...row, data: {}, issues: ["Thiếu tên"] }, records).kind,
    "invalid",
  );
  const warning = classify(
    { ...row, matches: [], issues: ["Rating lỗi"] },
    records,
  );
  assert.equal(warning.kind, "warning");
  assert.equal(summarizeDecisions([warning], new Set(), [2]).imported, 1);
});
test("mapping theo nguồn dùng lại tên header khi thứ tự thay đổi", () => {
  const result = reuseTemplate(
    ["Địa bàn riêng", "Brand", "Website"],
    ["Brand", "Địa bàn riêng"],
    { name: 0, address: 1 },
    { website: 2 },
  );
  assert.deepEqual(result, { name: 1, address: 0, website: 2 });
});
