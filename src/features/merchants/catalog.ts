import { z } from "zod";
import { channels, fold, type Axio } from "../import/axio.ts";
import { geoFields, geoKey, type Geography } from "./geography.ts";
import type { Assessment } from "./hybrid-scoring.ts";
import type { Scoring } from "./scoring.ts";
import type { DecisionProfile } from "./decision-access.ts";

export type Merchant = Partial<Scoring> & {
  assessment?: Assessment;
  decisionProfile?: DecisionProfile;
  decisionRevision?: number;
  aiAt?: string;
  doNotContact?: boolean;
  aiVerifiedNeeds?: string[];
  aiVerifiedObjections?: string[];
  importWarnings?: string[];
  updatedAt?: string;
  id: string;
  code: string;
  name: string;
  category: string;
  area: string;
  status: string;
  source?: string;
  batchId?: string;
  sourceRow?: number;
  duplicateReview?: boolean;
  axio?: Axio;
  geography?: Geography;
};
export const statuses = {
  new: "Mới",
  contacted: "Đã liên hệ",
  potential: "Tiềm năng",
  archived: "Lưu trữ",
} as const;
const text = z.string().trim().max(160).catch("").default("");
const number = (max: number) =>
  z.coerce.number().min(0).max(max).catch(0).default(0);
const multi = (field: (typeof geoFields)[number]) =>
  z
    .preprocess(
      (input) => (typeof input === "string" ? [input] : input),
      z.array(z.string().trim().min(1).max(160)).max(100).catch([]).default([]),
    )
    .transform((values) => [
      ...new Set(values.map((value) => geoKey(field, value)).filter(Boolean)),
    ]);
const date = z
  .union([z.literal(""), z.iso.date()])
  .catch("")
  .default("");
export const geoFilterSchema = z.object({
  province: multi("province"),
  district: multi("district"),
  ward: multi("ward"),
  street: multi("street"),
});
export const filtersSchema = geoFilterSchema.extend({
  decisionStage: z
    .enum([
      "",
      "unverified",
      "store",
      "roleKnown",
      "identified",
      "direct",
      "discussed",
      "appointment",
      "declined",
      "restricted",
    ])
    .catch("")
    .default(""),
  aiStatus: z.enum(["", "analyzed", "unanalysed"]).catch("").default(""),
  importedFrom: date,
  importedTo: date,
  aiPriority: z
    .enum(["", "high", "potential", "verify", "low", "veryLow", "none"])
    .catch("")
    .default(""),
  signingMin: number(100),
  contactMin: number(100),
  sort: z
    .enum([
      "",
      "aiScore",
      "priorityScore",
      "contactabilityScore",
      "district",
      "rating",
      "street",
    ])
    .catch("")
    .default(""),
  q: text,
  category: text,
  area: text,
  rating: number(5),
  reviews: number(100000000).pipe(z.number().int().catch(0)),
  phoneType: text,
  status: z
    .enum(["", "new", "contacted", "potential", "archived"])
    .catch("")
    .default(""),
  source: text,
  batch: z
    .string()
    .regex(/^(?:[a-f0-9]{24})?$/)
    .catch("")
    .default(""),
  pageSize: z
    .string()
    .or(z.number())
    .transform(Number)
    .pipe(
      z.union([z.literal(10), z.literal(25), z.literal(50), z.literal(100)]),
    )
    .catch(10)
    .default(10),
  page: z.coerce.number().int().min(1).max(100000).catch(1).default(1),
  view: z.enum(["table", "card"]).catch("table").default("table"),
  zalo: z.enum(["", "yes", "no"]).catch("").default(""),
  phone: z.enum(["", "yes", "no"]).catch("").default(""),
  website: z.enum(["", "yes", "no"]).catch("").default(""),
  email: z.enum(["", "yes", "no"]).catch("").default(""),
  facebook: z.enum(["", "yes", "no"]).catch("").default(""),
  tiktok: z.enum(["", "yes", "no"]).catch("").default(""),
});
export type Filters = z.infer<typeof filtersSchema>;
export const contactFilters = [
  "phone",
  "zalo",
  "website",
  "email",
  "facebook",
  "tiktok",
] as const;
export const catalogPageSizes = [10, 25, 50, 100] as const;
export function searchText(
  merchant: Pick<Merchant, "name" | "code" | "category" | "area" | "axio">,
) {
  return fold(
    [
      merchant.name,
      merchant.code,
      merchant.category,
      merchant.area,
      merchant.axio?.address,
      merchant.axio?.phone,
      merchant.axio?.email,
    ]
      .filter(Boolean)
      .join(" "),
  );
}
export function matchesFilters(m: Merchant, f: Filters) {
  return (
    (!f.q || searchText(m).includes(fold(f.q))) &&
    (!f.category || f.category === m.category) &&
    (!f.area || f.area === m.area) &&
    (!f.rating || (m.axio?.rating ?? -1) >= f.rating) &&
    (!f.reviews || (m.axio?.reviews ?? -1) >= f.reviews) &&
    (!f.phoneType || f.phoneType === m.axio?.phoneType) &&
    (!f.status || f.status === m.status) &&
    (!f.source || f.source === m.source) &&
    (!f.batch || f.batch === m.batchId) &&
    contactFilters.every(
      (channel) =>
        !f[channel] || Boolean(m.axio?.[channel]) === (f[channel] === "yes"),
    )
  );
}
export function contactCoverage(data: Axio | undefined) {
  return channels.filter((channel) => Boolean(data?.[channel]));
}
export const contactLabels = {
  phone: "Điện thoại",
  zalo: "Zalo",
  website: "Website",
  email: "Email",
  facebook: "Facebook",
  tiktok: "TikTok",
};
export const completenessFields = [
  "name",
  "category",
  "address",
  "phone",
  "rating",
  "reviews",
] as const;
export const ratingLabels = [
  "Dưới 3",
  "3 đến dưới 4",
  "4 đến 5",
  "Chưa có rating",
];
export type Bucket = { label: string; count: number };
export type BatchSummary = {
  source?: string;
  contributor?: string;
  updated?: number;
  warnings?: number;
  failed?: number;
  id: string;
  label: string;
  date: string;
  status: string;
  rowCount: number;
  valid: number;
  duplicate: number;
  incomplete: number;
  imported: number;
};
export type Dashboard = {
  total: number;
  phone: number;
  zalo: number;
  duplicate: number;
  completeness: number;
  categories: Bucket[];
  ratings: Bucket[];
  contact: Bucket[];
  phoneTypes: Bucket[];
  batches: BatchSummary[];
  valid: number;
  duplicateLeads: number;
  incomplete: number;
};
export function summarize(
  merchants: readonly Merchant[],
  batches: BatchSummary[],
): Dashboard {
  const category = new Map<string, number>(),
    phoneType = new Map<string, number>();
  const ratings = ratingLabels.map((label) => ({ label, count: 0 }));
  const contact = channels.map((channel) => ({
    label: contactLabels[channel],
    count: 0,
  }));
  let complete = 0;
  for (const m of merchants) {
    const a = m.axio ?? {};
    const increment = (map: Map<string, number>, label: string) =>
      map.set(label, (map.get(label) ?? 0) + 1);
    increment(category, m.category || "Chưa phân loại");
    increment(phoneType, a.phoneType || "Chưa phân loại");
    const r = a.rating;
    ratings[r === undefined ? 3 : r < 3 ? 0 : r < 4 ? 1 : 2].count++;
    channels.forEach((channel, index) => {
      if (a[channel]) contact[index].count++;
    });
    complete += completenessFields.filter((field) =>
      field === "name"
        ? m.name
        : field === "category"
          ? m.category
          : a[field] !== undefined && a[field] !== "",
    ).length;
  }
  const buckets = (map: Map<string, number>) =>
    Array.from(map, ([label, count]) => ({ label, count })).sort(
      (a, b) => b.count - a.count || a.label.localeCompare(b.label, "vi"),
    );
  const completed = batches.filter((batch) => batch.status === "completed");
  return {
    total: merchants.length,
    phone: contact[0].count,
    zalo: contact[1].count,
    duplicate: merchants.filter((m) => m.duplicateReview).length,
    completeness: merchants.length
      ? Math.round(
          (100 * complete) / (merchants.length * completenessFields.length),
        )
      : 0,
    categories: buckets(category),
    ratings,
    contact,
    phoneTypes: buckets(phoneType),
    batches,
    valid: completed.reduce((sum, batch) => sum + batch.valid, 0),
    duplicateLeads: completed.reduce((sum, batch) => sum + batch.duplicate, 0),
    incomplete: completed.reduce((sum, batch) => sum + batch.incomplete, 0),
  };
}

export function catalogUrl(filters: Filters) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (
      !value ||
      (key === "page" && value === 1) ||
      (key === "pageSize" && value === 10) ||
      (key === "view" && value === "table")
    )
      continue;
    if (Array.isArray(value)) value.forEach((item) => params.append(key, item));
    else params.set(key, String(value));
  }
  return "/merchants" + (params.size ? "?" + params.toString() : "");
}
