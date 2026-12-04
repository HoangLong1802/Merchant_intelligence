export const fields = {
  ordinal: "STT",
  name: "Tên doanh nghiệp",
  category: "Danh mục",
  address: "Địa chỉ",
  phone: "Điện thoại",
  phoneType: "Loại SĐT",
  zalo: "Link Zalo",
  website: "Website",
  email: "Email",
  emailStatus: "Trạng thái email",
  otherEmail: "Email khác",
  hotline: "Hotline / SĐT Website",
  rating: "Đánh giá",
  reviews: "Lượt đánh giá",
  maps: "Liên kết Google Maps",
  latitude: "Vĩ độ",
  longitude: "Kinh độ",
  technology: "Công nghệ / CMS",
  pixel: "Pixel Quảng cáo & Đo lường",
  facebook: "Facebook",
  instagram: "Instagram",
  linkedin: "LinkedIn",
  tiktok: "TikTok",
  youtube: "YouTube",
  twitter: "X (Twitter)",
} as const;
export type Field = keyof typeof fields;
export type Mapping = Partial<Record<Field, number>>;
export type Sheet = {
  name: string;
  headers: string[];
  rows: { number: number; cells: string[] }[];
};
export type Axio = Partial<
  Record<
    Exclude<Field, "rating" | "reviews" | "latitude" | "longitude">,
    string
  >
> &
  Partial<Record<"rating" | "reviews" | "latitude" | "longitude", number>>;
export const links = [
  "zalo",
  "website",
  "maps",
  "facebook",
  "instagram",
  "linkedin",
  "tiktok",
  "youtube",
  "twitter",
] as const;
export const channels = [
  "phone",
  "zalo",
  "website",
  "email",
  "facebook",
  "tiktok",
] as const;

export function fold(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/đ/g, "d")
    .trim();
}
const key = (value: string) =>
  fold(value)
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const aliases: Partial<Record<Field, string[]>> = {
  name: ["Tên cửa hàng", "Tên", "Business name", "Name"],
  category: ["Ngành hàng", "Category"],
  address: ["Address"],
  phone: ["SĐT", "Phone", "Số điện thoại"],
  phoneType: ["Phone type"],
  zalo: ["Zalo"],
  rating: ["Rating"],
  reviews: ["Reviews", "Review count"],
  maps: ["Google Maps", "Maps URL"],
  latitude: ["Latitude", "Lat"],
  longitude: ["Longitude", "Lng"],
  twitter: ["Twitter", "X"],
};
export function guessMapping(headers: string[]): Mapping {
  return Object.fromEntries(
    Object.entries(fields).flatMap(([field, label]) => {
      const options = [label, ...(aliases[field as Field] ?? [])].map(key);
      const index = headers.findIndex((header) =>
        options.includes(key(header)),
      );
      return index >= 0 ? [[field, index]] : [];
    }),
  );
}
export function normalizePhone(value: string) {
  if (!/^\+?[\d ().-]+$/.test(value.trim())) return undefined;
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("0084")) digits = "0" + digits.slice(4);
  else if (digits.startsWith("84") && digits.length >= 11)
    digits = "0" + digits.slice(2);
  return /^0\d{8,10}$|^1[89]00\d{4,6}$/.test(digits) ? digits : undefined;
}
const hosts: Partial<Record<Field, string[]>> = {
  zalo: ["zalo.me"],
  maps: ["google.com", "google.com.vn", "maps.app.goo.gl", "goo.gl"],
  facebook: ["facebook.com", "fb.com"],
  instagram: ["instagram.com"],
  linkedin: ["linkedin.com"],
  tiktok: ["tiktok.com"],
  youtube: ["youtube.com", "youtu.be"],
  twitter: ["twitter.com", "x.com"],
};
export function safeLink(value: string, field: (typeof links)[number]) {
  try {
    if (/[\s\\]/.test(value)) return undefined;
    const url = new URL(
      /^[\w+.-]+:\/\//.test(value) ? value : "https://" + value,
    );
    if (
      !["https:", "http:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      !url.hostname.includes(".")
    )
      return undefined;
    if (
      hosts[field] &&
      !hosts[field].some(
        (host) => url.hostname === host || url.hostname.endsWith("." + host),
      )
    )
      return undefined;
    return url.href.length <= 4000 ? url.href : undefined;
  } catch {
    return undefined;
  }
}
export function identity(data: Axio) {
  const safeMaps = data.maps ? safeLink(data.maps, "maps") : undefined;
  const url = safeMaps ? new URL(safeMaps) : undefined;
  const query = url?.searchParams.get("q") ?? url?.searchParams.get("query");
  const place =
    url?.searchParams.get("query_place_id") ??
    url?.searchParams.get("place_id") ??
    (query?.startsWith("place_id:") ? query.slice(9) : undefined) ??
    url?.pathname.match(/!(?:1s|19s)(ChI[A-Za-z0-9_-]+)/)?.[1];
  const nameAddress =
    data.name && data.address
      ? key(data.name) + "|" + key(data.address)
      : undefined;
  if (url) {
    url.hash = "";
    for (const param of [
      "entry",
      "g_ep",
      "utm_source",
      "utm_medium",
      "utm_campaign",
    ])
      url.searchParams.delete(param);
    url.searchParams.sort();
  }
  const coords =
    data.latitude !== undefined && data.longitude !== undefined
      ? data.latitude.toFixed(5) + "," + data.longitude.toFixed(5)
      : undefined;
  return {
    place,
    nameAddress,
    phone: data.phone,
    maps: url
      ? url.host.replace(/^www\./, "") +
        url.pathname.replace(/\/$/, "") +
        url.search
      : undefined,
    coords,
  };
}
export type Identity = ReturnType<typeof identity>;
export type Candidate = { id: string; name: string; identity: Identity };
export type ParsedRow = Sheet["rows"][number] & {
  data: Axio;
  issues: string[];
  matches: { id: string; name: string; reasons: string[] }[];
};
const reasons = {
  place: "Place ID",
  nameAddress: "Tên và địa chỉ",
  phone: "Số điện thoại dùng chung",
  maps: "Google Maps URL",
  coords: "Tọa độ",
} as const;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function analyze(
  sheet: Sheet,
  mapping: Mapping,
  existing: Candidate[] = [],
): ParsedRow[] {
  const indexes = Object.values(mapping);
  if (
    new Set(indexes).size !== indexes.length ||
    indexes.some(
      (i) => !Number.isInteger(i) || i < 0 || i >= sheet.headers.length,
    )
  ) {
    throw new Error("Mỗi trường phải dùng một cột nguồn hợp lệ và riêng biệt.");
  }
  if (mapping.name === undefined)
    throw new Error("Cần ánh xạ tên doanh nghiệp.");
  const grouped = new Map<string, Candidate[]>();
  function register(candidate: Candidate) {
    for (const [field, value] of Object.entries(candidate.identity)) {
      if (!value) continue;
      const lookup = field + ":" + value;
      const group = grouped.get(lookup);
      if (group) group.push(candidate);
      else grouped.set(lookup, [candidate]);
    }
  }
  existing.forEach(register);
  return sheet.rows.map((row) => {
    const data: Axio = {};
    const issues: string[] = [];
    for (const field of Object.keys(fields) as Field[]) {
      const index = mapping[field];
      const value = index === undefined ? "" : (row.cells[index] ?? "").trim();
      if (!value || /^(-|n\/a|null)$/i.test(value)) continue;
      switch (field) {
        case "rating":
        case "reviews":
        case "latitude":
        case "longitude": {
          const number = Number(value.replace(",", "."));
          const valid =
            Number.isFinite(number) &&
            (field === "rating"
              ? number >= 0 && number <= 5
              : field === "reviews"
                ? Number.isSafeInteger(number) && number >= 0
                : Math.abs(number) <= (field === "latitude" ? 90 : 180));
          if (valid) data[field] = number;
          else issues.push(fields[field] + " không hợp lệ");
          break;
        }
        case "phone":
        case "hotline": {
          const phone = normalizePhone(value);
          if (phone) data[field] = phone;
          else issues.push(fields[field] + " không hợp lệ");
          break;
        }
        case "email":
        case "otherEmail": {
          const addresses =
            field === "email"
              ? [value]
              : value
                  .split(/[;,]/)
                  .map((email) => email.trim())
                  .filter(Boolean);
          const valid = addresses.filter(
            (email) => email.length <= 254 && emailPattern.test(email),
          );
          if (
            valid.length !== addresses.length ||
            !valid.length ||
            valid.join("; ").length > 2000
          )
            issues.push(fields[field] + " không hợp lệ");
          if (valid.length && valid.join("; ").length <= 2000)
            data[field] = valid.join("; ");
          break;
        }
        default:
          if ((links as readonly string[]).includes(field)) {
            const link = safeLink(value, field as (typeof links)[number]);
            if (link) data[field] = link;
            else issues.push(fields[field] + " không hợp lệ");
          } else if (
            value.length <=
            (field === "name" ? 160 : field === "category" ? 80 : 2000)
          )
            data[field] =
              field === "name" || field === "address"
                ? value
                    .normalize("NFC")
                    .replace(/\s+/g, " ")
                    .replace(/\s*,\s*/g, ", ")
                : value;
          else issues.push(fields[field] + " vượt giới hạn ký tự");
      }
    }
    if (!data.name) issues.push("Thiếu tên doanh nghiệp");
    if (!data.address) issues.push("Thiếu địa chỉ");
    if (!(
      data.phone ||
      data.zalo ||
      data.email ||
      data.website ||
      data.facebook ||
      data.tiktok ||
      data.hotline
    ))
      issues.push("Thiếu kênh liên hệ");
    if ((data.latitude === undefined) !== (data.longitude === undefined))
      issues.push("Thiếu một thành phần tọa độ");
    const matchMap = new Map<string, ParsedRow["matches"][number]>();
    const fingerprints = identity(data);
    for (const [field, value] of Object.entries(fingerprints)) {
      if (!value) continue;
      for (const candidate of (grouped.get(field + ":" + value) ?? []).slice(
        0,
        12,
      )) {
        const reason = reasons[field as keyof typeof reasons];
        const match = matchMap.get(candidate.id);
        if (match) match.reasons.push(reason);
        else
          matchMap.set(candidate.id, {
            id: candidate.id,
            name: candidate.name,
            reasons: [reason],
          });
        if (field === "phone") {
          const address = fingerprints.nameAddress?.split("|")[1];
          const previousAddress = candidate.identity.nameAddress?.split("|")[1];
          if (address && previousAddress && address !== previousAddress)
            matchMap
              .get(candidate.id)
              ?.reasons.push("Khác địa chỉ · có thể là chi nhánh");
        }
      }
    }
    if (data.name)
      register({
        id: "row-" + row.number,
        name: data.name,
        identity: fingerprints,
      });
    return { ...row, data, issues, matches: [...matchMap.values()] };
  });
}

export function rowStats(rows: ParsedRow[]) {
  return {
    valid: rows.filter(
      (row) => row.data.name && !row.issues.length && !row.matches.length,
    ).length,
    duplicate: rows.filter((row) => row.matches.length).length,
    incomplete: rows.filter((row) => row.issues.length).length,
  };
}
