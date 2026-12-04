import assert from "node:assert/strict";
import { test } from "node:test";
import { filtersSchema } from "../src/features/merchants/catalog.ts";
import {
  geographyInput,
  mapsHref,
  parseGeography,
} from "../src/features/merchants/geography.ts";

test("tách địa giới cũ theo tiền tố, giữ địa chỉ gốc và tọa độ hợp lệ", () => {
  const raw =
    "12/3 Đ.  Nguyễn Văn Ví Dụ, P. 5, Q. Bình Thạnh, TP.HCM, Việt Nam";
  const geo = parseGeography(raw, 10.8, 106.7);
  assert.equal(geo.fullAddress, raw);
  assert.equal(geo.houseNumber, "12/3");
  assert.equal(geo.street, "Nguyễn Văn Ví Dụ");
  assert.equal(geo.legacyDistrict, "Quận Bình Thạnh");
  assert.equal(geo.legacyWard, "P. 5");
  assert.equal(geo.currentWard, "Phường Bình Lợi Trung");
  assert.deepEqual(geo.keys, {
    province: "ho chi minh",
    district: "binh thanh",
    ward: "binh loi trung",
    street: "nguyen van vi du",
  });
  assert.match(mapsHref(geo) ?? "", /10\.8%2C106\.7$/);
});

test("nhận diện phường mới có căn cứ và giữ địa giới mơ hồ ở trạng thái chưa xác định", () => {
  const modern = parseGeography(
    "12 Đường Ví Dụ, Gia Định, Hồ Chí Minh, Việt Nam",
  );
  assert.equal(modern.currentWard, "Phường Gia Định");
  assert.equal(modern.legacyDistrict, "Quận Bình Thạnh");
  assert.equal(modern.geoMappingSource, "1685/NQ-UBTVQH15");
  const multiple = parseGeography(
    "12 Đường Ví Dụ, Phường Bình Phú, Hồ Chí Minh",
    10.7,
    106.6,
  );
  assert.equal(multiple.currentWard, "Phường Bình Phú");
  assert.equal(multiple.legacyDistrict, undefined);
  const conflicting = parseGeography(
    "12 Đường Ví Dụ, Phường Gia Định, Quận 3, Hồ Chí Minh",
  );
  assert.equal(conflicting.legacyDistrict, undefined);
  assert.equal(conflicting.geoMappingSource, "conflict");
  const ambiguous = parseGeography(
    "12 Đường Ví Dụ, Bình Thạnh, Hồ Chí Minh, Việt Nam",
  );
  assert.equal(ambiguous.ward, undefined);
  assert.equal(ambiguous.district, undefined);
  const explicit = parseGeography("12 Phố Ví Dụ, Xã X, Hà Nội");
  assert.equal(explicit.ward, "Xã X");
  assert.equal(explicit.district, undefined);
});

test("bộ lọc nhận nhiều địa danh, ngày thực và từ khóa không dấu", () => {
  const filters = filtersSchema.parse({
    province: ["Hà Nội", "ha noi", "TP.HCM"],
    street: ["Đ. Ví Dụ", "ví dụ"],
    importedFrom: "2025-02-30",
    importedTo: "2025-02-28",
  });
  assert.deepEqual(filters.province, ["ha noi", "ho chi minh"]);
  assert.deepEqual(filters.street, ["vi du"]);
  assert.equal(filters.importedFrom, "");
  assert.equal(filters.importedTo, "2025-02-28");
  assert.equal(
    geographyInput.safeParse({
      province: "",
      district: "",
      ward: "",
      street: "",
      houseNumber: "",
      latitude: 12,
      longitude: null,
    }).success,
    false,
  );
});
