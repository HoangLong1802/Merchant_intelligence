import { signalsFor } from "../ai-pilot/analyst.ts";
import { normalizePhone, safeLink, type Axio } from "../import/axio.ts";
import { parseGeography } from "./geography.ts";
import {
  decisionProfileSchema,
  decisionScores,
  emptyDecision,
  type DecisionFactor,
  type DecisionProfile,
  type DecisionStage,
} from "./decision-access.ts";
import type { Merchant } from "./catalog.ts";

export const scoringVersion = "scoring-v4-decision-access";
export const scoringRules = {
  fit: {
    industry: 15,
    growth: 20,
    value: 15,
    policy: 15,
    trust: 15,
    decision: 10,
    rating: 5,
    reviews: 5,
  },
  reviewScale: 300,
  ratingPrior: { mean: 3.5, reviews: 20 },
  freshnessDays: 90,
  contact: { phone: 30, zalo: 25, facebook: 10, email: 5, address: 30 },
  priority: { fit: 0.65, contact: 0.35 },
  objections: { timing: 3, "unclear-value": 6, capacity: 8, policy: 15 },
  sufficientCoverage: 80,
  minimumCoverage: 50,
  minimumP1Criteria: 5,
} as const;
export const priorities = ["P1", "P2", "P3", "P4", "P5"] as const;
export type Priority = (typeof priorities)[number];
export function priorityBand(score: number): Priority {
  return score >= 85
    ? "P1"
    : score >= 70
      ? "P2"
      : score >= 50
        ? "P3"
        : score >= 30
          ? "P4"
          : "P5";
}
export const confidenceLabels = {
  sufficient: "Cao",
  moderate: "Trung bình",
  insufficient: "Cần xác minh",
} as const;
export const contactNames = {
  phone: "Gọi điện",
  zalo: "Zalo",
  facebook: "Facebook",
  email: "Email",
  address: "Gặp trực tiếp",
} as const;
export type ContactKey = keyof typeof contactNames;
type FitKey = keyof typeof scoringRules.fit;
type Objection = keyof typeof scoringRules.objections;
type Evidence = {
  customerGrowth?: boolean;
  valueFit?: boolean;
  policyFit?: boolean;
  trustVerified?: boolean;
  decisionAccess?: boolean;
};
export type Scoring = {
  businessFitScore: number | null;
  fitUpperBound: number;
  contactReadiness: {
    freshness: "unknown" | "recent" | "stale";
    decisionMaker: "unknown" | "verified" | "unavailable";
    attempts: number;
    outcome: OutreachOutcome | null;
  };
  contactDataScore: number;
  decisionMakerAccessibilityScore: number | null;
  decisionEvidenceCompleteness: number;
  decisionStage: DecisionStage;
  decisionFactors: DecisionFactor[];
  priorityScore: number | null;
  priorityLevel: Priority | null;
  dataConfidence: keyof typeof confidenceLabels;
  dataCompleteness: number;
  scoringVersion: string;
  scoreFactors: {
    key: FitKey;
    label: string;
    points: number | null;
    weight: number;
    evidence: string;
    state: "positive" | "negative" | "unknown";
  }[];
  contactFactors: {
    key: ContactKey;
    status: "recorded" | "verified" | "invalid" | "missing" | "same-contact";
    points: number;
    weight: number;
  }[];
  scoreObjections: { key: Objection; points: number }[];
  scoreRestricted: boolean;
};
export type ScoringInput = Pick<
  Merchant,
  | "category"
  | "area"
  | "status"
  | "axio"
  | "geography"
  | "doNotContact"
  | "aiVerifiedNeeds"
  | "aiVerifiedObjections"
> & {
  name?: string;
  scoringEvidence?: Evidence;
  decisionProfile?: DecisionProfile;
  verifiedContactChannels?: ContactKey[];
  contactEvidence?: {
    verifiedOn?: Date;
    outcome?: OutreachOutcome;
    declined?: boolean;
  };
  outreach?: {
    attempts: number;
    lastOutcome?: OutreachOutcome;
    refused?: boolean;
  };
};
const foodAndBeverage = ["Cafe", "Trà sữa", "Nhà hàng", "Quán ăn"];
export type OutreachOutcome = "reached" | "no-response" | "declined";
const round = (value: number) => Math.round(value * 10) / 10;
export function decisionProfileFor(merchant: ScoringInput) {
  const parsed = decisionProfileSchema.safeParse(
    merchant.decisionProfile ?? {},
  );
  return parsed.success ? parsed.data : emptyDecision;
}
export const scoreRestricted = (m: ScoringInput) =>
  m.status === "archived" ||
  m.doNotContact === true ||
  m.decisionProfile?.declined === true ||
  m.contactEvidence?.declined === true ||
  m.contactEvidence?.outcome === "declined" ||
  m.outreach?.lastOutcome === "declined" ||
  m.outreach?.refused === true;

function contactLink(value: string | undefined, field: "zalo" | "facebook") {
  const link = value && safeLink(value, field);
  if (!link) return false;
  const url = new URL(link);
  const first = url.pathname.split("/").filter(Boolean)[0]?.toLowerCase();
  return Boolean(
    first &&
    ![
      "login",
      "share",
      "sharer",
      "help",
      "dialog",
      "watch",
      "reel",
      "reels",
      "groups",
      "oauth",
    ].includes(first) &&
    (first !== "profile.php" || /^\d+$/.test(url.searchParams.get("id") ?? "")),
  );
}

function zaloPhone(link?: string) {
  if (!link) return undefined;
  const path = new URL(link).pathname.split("/").filter(Boolean)[0];
  if (!path) return undefined;
  try {
    return normalizePhone(decodeURIComponent(path));
  } catch {
    return undefined;
  }
}

function addressAvailable(merchant: ScoringInput) {
  const address =
    merchant.geography?.originalAddress ||
    merchant.geography?.fullAddress ||
    merchant.axio?.address;
  const parsed = parseGeography(
    address,
    merchant.axio?.latitude,
    merchant.axio?.longitude,
  );
  const geo = merchant.geography
    ? merchant.geography.manual
      ? merchant.geography
      : { ...parsed, ...merchant.geography }
    : parsed;
  const locality = geo.province || geo.ward || geo.district;
  const coordinates =
    typeof geo.latitude === "number" &&
    typeof geo.longitude === "number" &&
    geo.latitude >= 8 &&
    geo.latitude <= 24 &&
    geo.longitude >= 102 &&
    geo.longitude <= 110;
  const structured = Boolean(
    locality && geo.street && (geo.houseNumber || coordinates),
  );
  return {
    present: Boolean(address || geo.normalizedAddress),
    valid: structured,
  };
}

export function contactScores(
  merchant: ScoringInput,
): Scoring["contactFactors"] {
  const a: Axio = merchant.axio ?? {};
  const phones = [a.phone, a.hotline]
    .flatMap((value) => (value ? [normalizePhone(value)] : []))
    .filter((value): value is string =>
      Boolean(value && !/^0?(\d)\1+$/.test(value)),
    );
  const phone = phones.length > 0;
  const zalo = a.zalo ? safeLink(a.zalo, "zalo") : undefined;
  const zaloNumber = zaloPhone(zalo);
  const duplicateZalo =
    phone &&
    (decisionProfileFor(merchant).samePhoneZalo ||
      Boolean(zaloNumber && phones.includes(zaloNumber)));
  const checks = {
    phone: { present: Boolean(a.phone || a.hotline), valid: phone },
    zalo: { present: Boolean(a.zalo), valid: contactLink(a.zalo, "zalo") },
    facebook: {
      present: Boolean(a.facebook),
      valid: contactLink(a.facebook, "facebook"),
    },
    email: {
      present: Boolean(a.email),
      valid: Boolean(
        a.email &&
        a.email.length <= 254 &&
        /^[^\s@]+@(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(a.email.trim()),
      ),
    },
    address: addressAvailable(merchant),
  };
  return (Object.keys(contactNames) as ContactKey[]).map((key) => {
    const { present, valid } = checks[key];
    const weight = scoringRules.contact[key];
    const duplicate = key === "zalo" && duplicateZalo && valid;
    const status = duplicate
      ? "same-contact"
      : valid
        ? merchant.verifiedContactChannels?.includes(key)
          ? "verified"
          : "recorded"
        : present
          ? "invalid"
          : "missing";
    return { key, status, points: valid && !duplicate ? weight : 0, weight };
  });
}

export function scoreMerchant(
  merchant: ScoringInput,
  approvedCategories: readonly string[] = [],
  now = new Date(),
): Scoring {
  const s = signalsFor(merchant);
  const input = merchant.scoringEvidence;
  const profile = decisionProfileFor(merchant);
  const factors: Scoring["scoreFactors"] = [];
  function add(
    key: FitKey,
    label: string,
    points: number | null,
    evidence: string,
  ) {
    factors.push({
      key,
      label,
      points,
      weight: scoringRules.fit[key],
      evidence,
      state: points === null ? "unknown" : points > 0 ? "positive" : "negative",
    });
  }
  function check(
    key: FitKey,
    label: string,
    value: boolean | undefined,
    positive: string,
    negative: string,
  ) {
    add(
      key,
      label,
      value === undefined ? null : value ? scoringRules.fit[key] : 0,
      value === undefined
        ? "Chưa có bằng chứng xác minh"
        : value
          ? positive
          : negative,
    );
  }
  const core =
    foodAndBeverage.includes(s.category) ||
    approvedCategories.includes(s.category);
  check(
    "industry",
    "Phù hợp mô hình SOLASO",
    s.category === "Khác" ? undefined : core,
    "Ngành trong phạm vi thử nghiệm: " + s.category,
    "Ngành ngoài phạm vi đã chọn",
  );
  check(
    "growth",
    "Nhu cầu tăng trưởng",
    input?.customerGrowth ??
      (s.verifiedNeeds.includes("traffic") ? true : undefined),
    "Đã xác minh nhu cầu tăng trưởng",
    "Đã xác minh chưa có nhu cầu",
  );
  check(
    "value",
    "Giá trị SOLASO mang lại",
    input?.valueFit,
    "Giá trị cho Merchant đã có bằng chứng",
    "Giá trị được xác minh chưa phù hợp",
  );
  check(
    "policy",
    "Chấp nhận chính sách",
    s.verifiedObjections.includes("policy") ? false : input?.policyFit,
    "Đã xác minh phù hợp chính sách",
    "Đã xác minh vướng chính sách",
  );
  check(
    "trust",
    "Niềm tin và nhận diện SOLASO",
    input?.trustVerified,
    "Chủ Merchant đã xác nhận nhận diện hoặc mức độ tin tưởng",
    "Đã xác minh trở ngại về niềm tin",
  );
  check(
    "decision",
    "Khả năng ra quyết định",
    profile.authority === "unknown" ? undefined : profile.authority === "yes",
    "Đã xác minh thẩm quyền của người quyết định",
    "Đầu mối đã kiểm tra không có thẩm quyền",
  );

  const reviews =
    s.reviews !== null && Number.isSafeInteger(s.reviews) && s.reviews >= 0
      ? s.reviews
      : null;
  const rating =
    s.rating !== null &&
    Number.isFinite(s.rating) &&
    s.rating >= 1 &&
    s.rating <= 5
      ? s.rating
      : null;
  const prior = scoringRules.ratingPrior;
  const smoothed =
    reviews && rating !== null
      ? (rating * reviews + prior.mean * prior.reviews) /
        (reviews + prior.reviews)
      : null;
  add(
    "rating",
    "Rating làm mượt",
    smoothed === null ? null : (scoringRules.fit.rating * (smoothed - 1)) / 4,
    smoothed === null
      ? "Thiếu rating hoặc số lượt đánh giá"
      : rating +
          "/5 từ " +
          reviews +
          " lượt · làm mượt " +
          round(smoothed) +
          "/5",
  );
  add(
    "reviews",
    "Độ phổ biến từ review",
    reviews === null
      ? null
      : scoringRules.fit.reviews *
          Math.min(
            1,
            Math.log1p(reviews) / Math.log1p(scoringRules.reviewScale),
          ),
    reviews === null
      ? "Chưa biết số lượt review"
      : reviews +
          " lượt · thang log, bão hòa ở " +
          scoringRules.reviewScale +
          " lượt",
  );

  const observed = factors.filter((f) => f.points !== null);
  const known = observed.reduce((sum, f) => sum + f.weight, 0);
  const total = factors.reduce((sum, f) => sum + f.weight, 0);
  const earned = observed.reduce((sum, f) => sum + (f.points ?? 0), 0);
  const completeness = (100 * known) / total;
  const businessFitScore = observed.length
    ? round((100 * earned) / total)
    : null;
  const fitUpperBound = round((100 * (earned + total - known)) / total);
  const scoreObjections = [...new Set(s.verifiedObjections as Objection[])].map(
    (key) => ({
      key,
      points: key === "policy" ? 0 : scoringRules.objections[key],
    }),
  );
  const penalty = scoreObjections.reduce((sum, item) => sum + item.points, 0);
  const contactFactors = contactScores(merchant);
  const contactDataScore = contactFactors.reduce((sum, c) => sum + c.points, 0);
  const restricted = scoreRestricted(merchant);
  const { hasPriorityEvidence, ...decision } = decisionScores(
    profile,
    contactFactors.some(
      (factor) => factor.key !== "address" && factor.points > 0,
    ),
    contactFactors.some(
      (factor) => factor.key === "address" && factor.points > 0,
    ),
    restricted,
  );
  const checked = merchant.contactEvidence?.verifiedOn;
  const age =
    checked instanceof Date
      ? (now.getTime() - checked.getTime()) / 86400000
      : NaN;
  const freshness =
    !Number.isFinite(age) || age < 0
      ? "unknown"
      : age <= scoringRules.freshnessDays
        ? "recent"
        : "stale";
  const decisionMaker =
    profile.authority === "unknown"
      ? "unknown"
      : profile.authority === "yes"
        ? "verified"
        : "unavailable";
  const outcome =
    merchant.outreach?.lastOutcome ?? merchant.contactEvidence?.outcome ?? null;
  const contactReadiness = {
    freshness,
    decisionMaker,
    attempts: merchant.outreach?.attempts ?? 0,
    outcome,
  } as const;
  const priorityScore =
    restricted || businessFitScore === null || !hasPriorityEvidence
      ? null
      : round(
          Math.max(
            0,
            businessFitScore * scoringRules.priority.fit +
              (decision.decisionMakerAccessibilityScore ?? 0) *
                scoringRules.priority.contact -
              penalty,
          ),
        );
  const sufficient =
    completeness >= scoringRules.sufficientCoverage &&
    observed.length >= scoringRules.minimumP1Criteria;
  const dataConfidence = sufficient
    ? "sufficient"
    : completeness >= scoringRules.minimumCoverage && observed.length >= 4
      ? "moderate"
      : "insufficient";
  const band = priorityScore === null ? null : priorityBand(priorityScore);
  const p1Evidence =
    sufficient &&
    input?.customerGrowth !== false &&
    factors.find((f) => f.key === "growth")?.state === "positive" &&
    input?.valueFit === true &&
    profile.authority === "yes" &&
    decision.decisionEvidenceCompleteness >= 80;
  return {
    businessFitScore,
    fitUpperBound,
    contactDataScore,
    ...decision,
    contactReadiness,
    priorityScore,
    priorityLevel: band === "P1" && !p1Evidence ? "P2" : band,
    dataConfidence,
    dataCompleteness: round(completeness),
    scoringVersion,
    scoreFactors: factors.map((f) => ({
      ...f,
      points: f.points === null ? null : round(f.points),
    })),
    contactFactors,
    scoreObjections,
    scoreRestricted: restricted,
  };
}
