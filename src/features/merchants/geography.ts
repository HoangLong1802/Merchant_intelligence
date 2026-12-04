import { z } from "zod";
import { fold, safeLink, type Axio } from "../import/axio.ts";
import { hcmCommunes } from "./hcm-communes.ts";
import {
  binhThanhWardChanges,
  crosswalkSource,
  crosswalkVersion,
  previousDistricts,
} from "./hcm-crosswalk.ts";

export const geoFields = ["province", "district", "ward", "street"] as const;
export type GeoField = (typeof geoFields)[number];
export const geoLabels: Record<GeoField, string> = {
  province: "Tỉnh / Thành phố",
  district: "Quận / Khu vực quận cũ",
  ward: "Phường / Xã",
  street: "Tên đường",
};
const part = z.string().trim().max(160);
export const geographyInput = z
  .strictObject({
    province: part,
    district: part,
    ward: part,
    street: part,
    houseNumber: z.string().trim().max(60),
    latitude: z.number().min(-90).max(90).nullable(),
    longitude: z.number().min(-180).max(180).nullable(),
  })
  .refine((value) => (value.latitude === null) === (value.longitude === null), {
    message: "Nhập cả vĩ độ và kinh độ hoặc để trống cả hai.",
  });
export type Geography = Partial<
  Record<GeoField | "houseNumber" | "fullAddress", string>
> & {
  latitude?: number;
  longitude?: number;
  manual?: boolean;
  keys?: Partial<Record<GeoField, string>>;
  originalAddress?: string;
  normalizedAddress?: string;
  legacyDistrict?: string;
  currentWard?: string;
  legacyWard?: string;
  geoMappingVersion?: string;
  geoMappingSource?: string;
  geoConfidence?: "high" | "partial" | "unknown";
};

// Province labels from both administrative periods. Filter options come from MongoDB.
const provinces =
  "An Giang|Bà Rịa - Vũng Tàu|Bắc Giang|Bắc Kạn|Bạc Liêu|Bắc Ninh|Bến Tre|Bình Định|Bình Dương|Bình Phước|Bình Thuận|Cà Mau|Cần Thơ|Cao Bằng|Đà Nẵng|Đắk Lắk|Đắk Nông|Điện Biên|Đồng Nai|Đồng Tháp|Gia Lai|Hà Giang|Hà Nam|Hà Nội|Hà Tĩnh|Hải Dương|Hải Phòng|Hậu Giang|Hòa Bình|Hồ Chí Minh|Huế|Hưng Yên|Khánh Hòa|Kiên Giang|Kon Tum|Lai Châu|Lâm Đồng|Lạng Sơn|Lào Cai|Long An|Nam Định|Nghệ An|Ninh Bình|Ninh Thuận|Phú Thọ|Phú Yên|Quảng Bình|Quảng Nam|Quảng Ngãi|Quảng Ninh|Quảng Trị|Sóc Trăng|Sơn La|Tây Ninh|Thái Bình|Thái Nguyên|Thanh Hóa|Thừa Thiên Huế|Tiền Giang|Trà Vinh|Tuyên Quang|Vĩnh Long|Vĩnh Phúc|Yên Bái".split(
    "|",
  );
const provinceFold = (value: string) =>
  fold(value)
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const provinceNames = new Map(
  provinces.map((name) => [provinceFold(name), name]),
);
for (const alias of ["hcm", "tphcm", "tp hcm", "sai gon"])
  provinceNames.set(alias, "Hồ Chí Minh");
const prefixes = {
  province: /^(?:tinh|thanh pho|tp)\s+/,
  district: /^(?:quan|huyen|thi xa|thanh pho|q|h|tx|tp)\s+/,
  ward: /^(?:phuong|xa|thi tran|dac khu|p|x|tt)\s+/,
  street: /^(?:duong\s+|pho\s+|d\.\s*)/,
};
export function geoKey(field: GeoField, value: string) {
  const folded =
    field === "province" ? provinceFold(value) : componentFold(value);
  const key = folded.replace(prefixes[field], "");
  return field === "province"
    ? provinceFold(provinceNames.get(key) ?? provinceNames.get(folded) ?? key)
    : key;
}
const componentFold = (value: string) =>
  fold(value)
    .replace(
      /^(q|p|tp|tx|tt|x|h)\.\s*|^(q|p)(?=\d)/,
      (_match, abbreviation, numbered) => (abbreviation ?? numbered) + " ",
    )
    .replace(/\s+/g, " ");
const hcmWards = new Map(
  hcmCommunes.map((label) => [geoKey("ward", label), label]),
);
function hcmWard(value: string) {
  const key = geoKey("ward", value);
  if (key !== "thanh an") return hcmWards.get(key);
  const label = value.normalize("NFC").toLocaleLowerCase("vi").trim();
  if (/^(?:xã\s+)?thạnh an$/.test(label)) return "xã Thạnh An";
  if (label === "xã thanh an") return "xã Thanh An";
  return undefined;
}
const legacyHcmDistricts = new Set(
  "Bình Tân|Bình Thạnh|Gò Vấp|Phú Nhuận|Tân Bình|Tân Phú|Bình Chánh|Cần Giờ|Củ Chi|Hóc Môn|Nhà Bè|Thủ Đức|Bà Rịa|Vũng Tàu|Phú Mỹ|Châu Đức|Long Điền|Xuyên Mộc|Côn Đảo|Dĩ An|Thuận An|Bến Cát|Tân Uyên|Thủ Dầu Một|Bắc Tân Uyên|Bàu Bàng|Dầu Tiếng|Phú Giáo"
    .split("|")
    .map(fold),
);
export function geoKeys(geo: Geography) {
  return Object.fromEntries(
    geoFields.flatMap((field) => {
      const key = geoKey(field, geo[field] ?? "");
      return key ? [[field, key]] : [];
    }),
  );
}
export const geographyVersion = crosswalkVersion;
export function enrichGeography(input: Geography): Geography {
  const result = { ...input, geoMappingVersion: crosswalkVersion };
  for (const field of [...geoFields, "houseNumber"] as const) {
    if (result[field])
      result[field] = result[field]
        .normalize("NFC")
        .replace(/\s+/g, " ")
        .trim();
  }
  const original = input.originalAddress ?? input.fullAddress;
  if (original) result.originalAddress = original;
  const ward = input.ward && geoKey("ward", input.ward);
  const district = input.district && geoKey("district", input.district);
  const official =
    input.province === "Hồ Chí Minh" && input.ward
      ? hcmWard(input.ward)
      : undefined;
  const candidates =
    official === "xã Thanh An"
      ? ["Huyện Dầu Tiếng"]
      : official === "xã Thạnh An"
        ? ["Huyện Cần Giờ"]
        : official && ward
          ? previousDistricts.get(ward)
          : undefined;
  const oldWard =
    district === "binh thanh" && ward
      ? binhThanhWardChanges.get(ward)
      : undefined;
  const matchesDistrict =
    district &&
    candidates?.find((label) => geoKey("district", label) === district);
  if (!input.manual && district && candidates?.length && !matchesDistrict) {
    delete result.district;
    delete result.legacyDistrict;
    result.geoMappingSource = "conflict";
  } else if (!input.manual && !result.district && candidates?.length === 1) {
    result.district = candidates[0];
    result.geoMappingSource = crosswalkSource;
  } else {
    if (matchesDistrict) result.district = matchesDistrict;
    else if (result.district)
      result.district = result.district
        .replace(/^q(?:\.\s*|(?=\d))/i, "Quận ")
        .replace(/^h\.\s*/i, "Huyện ")
        .replace(/^tx\.\s*/i, "Thị xã ")
        .replace(/^tp\.\s*/i, "Thành phố ");
    result.geoMappingSource = input.manual
      ? "manual"
      : oldWard || official
        ? crosswalkSource
        : "address";
  }
  const currentWard = oldWard ?? official;
  if (currentWard) {
    result.currentWard = currentWard.replace(/^./, (char) =>
      char.toUpperCase(),
    );
    result.ward = result.currentWard;
  }
  if (input.ward && !official) result.legacyWard = input.ward.normalize("NFC");
  if (result.district) result.legacyDistrict = result.district;
  result.geoConfidence =
    result.legacyDistrict && result.ward
      ? "high"
      : result.province
        ? "partial"
        : "unknown";
  result.normalizedAddress = [
    [result.houseNumber, result.street].filter(Boolean).join(" "),
    result.currentWard ?? result.ward,
    result.legacyDistrict,
    result.province,
  ]
    .filter(Boolean)
    .join(", ");
  result.keys = geoKeys(result);
  return result;
}

export function parseGeography(
  fullAddress?: string,
  latitude?: number,
  longitude?: number,
): Geography {
  const result: Geography = {
    manual: false,
    ...(fullAddress && { fullAddress }),
    ...(latitude !== undefined &&
      Number.isFinite(latitude) &&
      Math.abs(latitude) <= 90 && { latitude }),
    ...(longitude !== undefined &&
      Number.isFinite(longitude) &&
      Math.abs(longitude) <= 180 && { longitude }),
  };
  const segments = (fullAddress ?? "")
    .split(/[,;\n]/)
    .map((part) => part.trim())
    .filter(Boolean);
  const last = segments.at(-1);
  if (last && /^(?:viet nam|vietnam|vn)$/.test(fold(last))) segments.pop();
  const province = segments
    .at(-1)
    ?.replace(/\s+\d{5,6}(?:\s+.*)?$|\s+(?:Việt Nam|Vietnam)$/i, "");
  if (province) {
    const name = provinceNames.get(geoKey("province", province));
    if (name || /^tinh\s+/.test(fold(province))) {
      result.province = name ?? province;
      segments.pop();
    }
  }
  const district = segments.filter((value) =>
    prefixes.district.test(componentFold(value)),
  );
  const ward = segments.filter((value) =>
    prefixes.ward.test(componentFold(value)),
  );
  if (district.length === 1) result.district = district[0];
  if (ward.length === 1) result.ward = ward[0];
  if (result.province === "Hồ Chí Minh" && segments.length >= 2) {
    const administrativeTail = segments.at(-1)!;
    const tailKey = fold(administrativeTail);
    const knownWard = hcmWard(administrativeTail);
    const formerDistrict = legacyHcmDistricts.has(tailKey);
    if (!ward.length && knownWard && !formerDistrict) result.ward = knownWard;
    if (!district.length && formerDistrict && (ward.length === 1 || !knownWard))
      result.district = administrativeTail;
  }

  const first = segments[0];
  if (first && !district.includes(first) && !ward.includes(first)) {
    const house = first.match(
      /^(?:số\s+)?(\d+[\p{L}]?(?:[/-]\d+[\p{L}]?)*)\s+(.+)$/iu,
    );
    if (house && /\p{L}/u.test(house[2])) {
      if (house[1].length <= 60) result.houseNumber = house[1];
      if (!/^(?:cu xa|toa nha|khu pho)\s+/.test(fold(house[2])))
        result.street = house[2].replace(/^(?:đường\s+|phố\s+|đ\.\s*)/i, "");
    } else if (prefixes.street.test(fold(first))) {
      result.street = first.replace(/^(?:đường\s+|phố\s+|đ\.\s*)/i, "");
    }
  }
  for (const field of geoFields) {
    if ((result[field]?.length ?? 0) > 160) delete result[field];
  }
  return enrichGeography(result);
}

export function mapsHref(geo?: Geography, axio?: Axio) {
  const source = axio?.maps && safeLink(axio.maps, "maps");
  const latitude = geo ? geo.latitude : axio?.latitude;
  const longitude = geo ? geo.longitude : axio?.longitude;
  const point =
    latitude !== undefined && longitude !== undefined
      ? [latitude, longitude].join(",")
      : undefined;
  const query = point ?? geo?.fullAddress ?? axio?.address;
  const search = query
    ? "https://www.google.com/maps/search/?api=1&query=" +
      encodeURIComponent(query)
    : undefined;
  return geo?.manual && point ? search : source || search;
}
