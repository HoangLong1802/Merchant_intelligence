import { z } from "zod";
import type { Merchant } from "../merchants/catalog.ts";
import { contextualScores } from "../merchants/hybrid-contract.ts";
import { businessModelSchema } from "../merchants/decision-access.ts";

import { briefSchema, conciseBrief } from "./brief.ts";

export const scoringPromptVersion = "merchant-hybrid-v3";
export const promptVersion = "merchant-compact-v3";
export const knowledgeFields = {
  model: "Mô hình SOLASO",
  benefits: "Lợi ích Merchant",
  creators: "Phân phối voucher qua Creator",
  target: "Ngành hàng mục tiêu",
  criteria: "Tiêu chí chọn Merchant",
  policy: "Chính sách hợp tác",
  process: "Quy trình tư vấn BD",
  barriers: "Rào cản phổ biến",
  objections: "Xử lý từ chối",
  cases: "Case study đã xác minh",
} as const;
export const categories = [
  "Cafe",
  "Trà sữa",
  "Nhà hàng",
  "Quán ăn",
  "Spa",
  "Barber",
  "Karaoke",
  "Giải trí",
  "Khác",
] as const;
export const channels = [
  "Gặp trực tiếp",
  "Gọi điện",
  "Zalo",
  "Facebook",
  "Email",
  "Kết hợp nhiều kênh",
  "Chưa đủ dữ liệu",
  "Không tiếp tục liên hệ",
] as const;
export const confidence = z.enum(["Thấp", "Trung bình", "Cao"]);
export const knowledgeSchema = z
  .object({
    notes: z
      .partialRecord(
        z.enum(
          Object.keys(knowledgeFields) as [
            keyof typeof knowledgeFields,
            ...(keyof typeof knowledgeFields)[],
          ],
        ),
        z
          .object({
            text: z.string().trim().max(500),
            share: z.boolean(),
            verified: z.boolean().optional(),
          })
          .strict(),
      )
      .default({}),
    approvedCategories: z
      .array(z.enum(categories))
      .max(categories.length)
      .default([]),
  })
  .strict();
export type Knowledge = z.infer<typeof knowledgeSchema>;
const bullets = z.array(z.string().min(1).max(140)).max(3);
export const output = z.object({
  confidenceLevel: confidence,
  summary: z.string().min(1).max(260),
  strengths: bullets,
  barriers: bullets,
  recommendedChannel: z.enum(channels),
  channelReason: z.string().max(150),
  salesAngle: z.string().max(180),
  openingScript: z.string().max(180),
  qualificationQuestions: bullets,
  suggestedOfferDirection: z.string().max(180),
  nextAction: z.string().max(140),
  missingInformation: bullets,
  contextualScores: contextualScores.optional(),
  supportingEvidence: bullets.optional(),
  assumptions: bullets.optional(),
  alternativeChannel: z.enum(channels).nullish(),
  quickBrief: briefSchema.nullish(),
  decisionAnalysis: z
    .object({
      hypotheses: z.array(businessModelSchema).max(3),
      channelOwner: z.string().max(180),
      verify: z.string().max(180),
      route: z.string().max(180),
      headquarters: z.string().max(180),
      presentation: z.string().max(180),
    })
    .optional(),
});
export type Result = z.infer<typeof output>;
export const pii =
  /(?:https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\d[\s.()+\-]*){7,})/i;
const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll("đ", "d")
    .trim();
const aliases: Record<string, (typeof categories)[number]> = {
  "ca phe": "Cafe",
  cafe: "Cafe",
  "quan ca phe": "Cafe",
  "coffee shop": "Cafe",
  coffee: "Cafe",
  "quan cafe": "Cafe",
  cafeteria: "Cafe",
  "bubble tea": "Trà sữa",
  restaurant: "Nhà hàng",
  "food and beverage": "Quán ăn",
  "f&b": "Quán ăn",
  fnb: "Quán ăn",
  "fast food restaurant": "Quán ăn",
  "tra sua": "Trà sữa",
  "nha hang": "Nhà hàng",
  "quan an": "Quán ăn",
  spa: "Spa",
  barber: "Barber",
  karaoke: "Karaoke",
  "giai tri": "Giải trí",
};
const regions = [
  "Hà Nội",
  "Hồ Chí Minh",
  "Đà Nẵng",
  "Hải Phòng",
  "Cần Thơ",
  "Huế",
  "Đồng Nai",
  "Bình Dương",
  "Khánh Hòa",
  "Lâm Đồng",
  "Quảng Ninh",
  "Nghệ An",
];
export function signalsFor(
  m: Pick<
    Merchant,
    | "category"
    | "area"
    | "status"
    | "axio"
    | "doNotContact"
    | "aiVerifiedNeeds"
    | "aiVerifiedObjections"
  > & { name?: string },
) {
  const a = m.axio ?? {};
  const cat = normalize(m.category);
  const category = Object.hasOwn(aliases, cat)
    ? aliases[cat]
    : /^(?:(?:quan|cua hang|tiem)\s+)?(?:ca phe|cafe|coffee)\b/.test(cat)
      ? "Cafe"
      : /^nha hang\b/.test(cat)
        ? "Nhà hàng"
        : /^quan an\b/.test(cat)
          ? "Quán ăn"
          : /^tra sua\b/.test(cat)
            ? "Trà sữa"
            : "Khác";
  const region =
    regions.find((r) =>
      [
        normalize(r),
        "thanh pho " + normalize(r),
        "tinh " + normalize(r),
      ].includes(normalize(m.area)),
    ) ?? null;
  const phoneType =
    Object.entries({
      "di dong": "Di động",
      "co dinh": "Cố định",
      hotline: "Hotline",
    }).find(([key]) => key === normalize(a.phoneType ?? ""))?.[1] ?? null;
  const nameMarkers = normalize(m.name ?? "");
  const structureSignal = /\bnhuong quyen\b|\bfranchise\b/.test(nameMarkers)
    ? "franchise-marker"
    : /\bchi nhanh\b|\bbranch\b|\bco so [0-9]+\b|\bchuoi\b/.test(nameMarkers)
      ? "branch-marker"
      : null;
  const tech = normalize(a.technology ?? "");
  const technologies = [
    "WordPress",
    "Shopify",
    "Wix",
    "Haravan",
    "Sapo",
  ].filter((item) => new RegExp("\\b" + normalize(item) + "\\b").test(tech));
  const advertising = normalize(a.pixel ?? "");
  const adSignals = [
    "Meta Pixel",
    "Facebook Pixel",
    "Google Analytics",
    "Google Tag Manager",
    "TikTok Pixel",
  ].filter((item) => advertising.includes(normalize(item)));
  const statuses = ["new", "contacted", "potential", "archived"];
  const restricted = m.status === "archived" || m.doNotContact === true;
  const available = restricted
    ? []
    : channels.filter(
        (channel) =>
          ({
            "Gặp trực tiếp": Boolean(a.address),
            "Gọi điện": Boolean(a.phone || a.hotline),
            Zalo: Boolean(a.zalo),
            Facebook: Boolean(a.facebook),
            Email: Boolean(a.email),
          })[channel as "Zalo"],
      );
  return {
    category,
    region,
    structureSignal,
    rating: a.rating ?? null,
    reviews: a.reviews ?? null,
    phoneType,
    contactRecorded: Boolean(
      a.phone || a.hotline || a.email || a.zalo || a.facebook,
    ),
    websiteRecorded: Boolean(a.website),
    social: [
      "facebook",
      "instagram",
      "linkedin",
      "tiktok",
      "youtube",
      "twitter",
    ].filter((key) => Boolean(a[key as "facebook"])),
    technologies,
    adSignals,
    status: statuses.includes(m.status) ? m.status : null,
    restricted,
    available,
    verifiedNeeds: (m.aiVerifiedNeeds ?? []).filter((item) =>
      ["voucher", "combo", "creator", "traffic"].includes(item),
    ),
    verifiedObjections: (m.aiVerifiedObjections ?? []).filter((item) =>
      ["timing", "capacity", "policy", "unclear-value"].includes(item),
    ),
  };
}
export function validateResult(
  value: unknown,
  s: ReturnType<typeof signalsFor>,
): Result {
  const checked = output.parse(value);
  if (
    [
      ...new Intl.Segmenter("vi", { granularity: "sentence" }).segment(
        checked.summary,
      ),
    ].length > 2
  )
    throw new Error("AI summary exceeds two sentences");
  if (pii.test(JSON.stringify(checked)))
    throw new Error("AI output contains contact data");
  return guardRecommendation(checked, s);
}

export function guardRecommendation(
  checked: Result,
  s: Pick<ReturnType<typeof signalsFor>, "restricted" | "available">,
): Result {
  if (s.restricted)
    return {
      ...checked,
      summary: "Cửa hàng đang hạn chế tiếp cận.",
      strengths: [],
      barriers: ["Trạng thái hồ sơ yêu cầu dừng liên hệ."],
      recommendedChannel: "Không tiếp tục liên hệ",
      channelReason: "Cửa hàng đã được lưu trữ hoặc đánh dấu không liên hệ.",
      salesAngle: "",
      openingScript: "",
      nextAction: "Giữ nguyên trạng thái không liên hệ.",
      suggestedOfferDirection: "",
      qualificationQuestions: [],
      decisionAnalysis: undefined,
      quickBrief: undefined,
      contextualScores: undefined,
      alternativeChannel: undefined,
      supportingEvidence: undefined,
      assumptions: undefined,
    };
  if (
    checked.alternativeChannel &&
    (!s.available.includes(checked.alternativeChannel) ||
      checked.alternativeChannel === checked.recommendedChannel)
  )
    checked = { ...checked, alternativeChannel: null };
  if (
    s.available.includes(checked.recommendedChannel) ||
    (checked.recommendedChannel === "Kết hợp nhiều kênh" &&
      s.available.length >= 2)
  )
    return checked;
  return {
    ...checked,
    recommendedChannel: "Chưa đủ dữ liệu",
    quickBrief: checked.quickBrief && {
      ...checked.quickBrief,
      approachStrategy: "",
      openingScript: "",
      closingStrategy: [],
      nextAction: "",
    },
    channelReason: "Chỉ đề xuất kênh đã có dữ liệu hợp lệ.",
  };
}

export function briefFor(result: Result) {
  if (result.recommendedChannel === "Không tiếp tục liên hệ") return null;
  if (result.quickBrief) return result.quickBrief;
  const brief = conciseBrief({
    quickSummary: result.summary,
    targetDecisionMaker: result.decisionAnalysis?.verify ?? "",
    approachStrategy:
      result.decisionAnalysis?.route ||
      [result.recommendedChannel, result.channelReason]
        .filter(Boolean)
        .join(" · "),
    opportunities: result.strengths.length
      ? result.strengths
      : [result.salesAngle],
    barriers: result.barriers,
    openingScript: result.openingScript,
    discoveryQuestions: result.qualificationQuestions,
    closingStrategy: [
      result.suggestedOfferDirection,
      result.decisionAnalysis?.presentation ?? "",
    ],
    nextAction: result.nextAction,
  });
  return Object.values(brief).some((value) => value.length > 0) ? brief : null;
}
