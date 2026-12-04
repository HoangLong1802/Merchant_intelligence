import { z } from "zod";

const evidence = z.enum(["unknown", "yes", "no"]);
export const decisionRoles = {
  unknown: "Chưa rõ vai trò",
  owner: "Chủ cửa hàng",
  manager: "Quản lý cửa hàng",
  staff: "Nhân viên",
  headquarters: "Đầu mối trụ sở",
} as const;
export const decisionStages = {
  unverified: "Chưa xác minh người quyết định",
  store: "Có thông tin liên hệ cửa hàng",
  roleKnown: "Đã xác định chủ hoặc quản lý",
  identified: "Đã xác minh quyền quyết định",
  direct: "Có liên hệ trực tiếp người quyết định",
  discussed: "Đã trao đổi",
  appointment: "Đã hẹn gặp",
  declined: "Đã từ chối liên hệ",
  restricted: "Dừng tiếp cận",
} as const;
export const businessModels = {
  family: "Quán kinh doanh gia đình",
  independent: "Cửa hàng độc lập",
  chain: "Chuỗi thương hiệu",
  franchise: "Cửa hàng nhượng quyền",
  marketing: "Có bộ phận Marketing",
  unknown: "Cơ cấu chưa xác định",
} as const;
export const businessModelSchema = z.enum([
  "family",
  "independent",
  "chain",
  "franchise",
  "marketing",
  "unknown",
]);
export const decisionProfileSchema = z
  .strictObject({
    role: z
      .enum(["unknown", "owner", "manager", "staff", "headquarters"])
      .default("unknown"),
    authority: evidence.default("unknown"),
    direct: evidence.default("unknown"),
    response: evidence.default("unknown"),
    meeting: evidence.default("unknown"),
    booked: z.boolean().default(false),
    simple: evidence.default("unknown"),
    scope: z.enum(["unknown", "local", "head-office"]).default("unknown"),
    businessModel: businessModelSchema.default("unknown"),
    verifiedLocations: z.number().int().min(1).max(10000).optional(),
    samePhoneZalo: z.boolean().default(false),
    declined: z.boolean().default(false),
  })
  .superRefine((value, ctx) => {
    if (
      value.authority === "yes" &&
      (value.role === "unknown" || value.role === "staff")
    )
      ctx.addIssue({
        code: "custom",
        path: ["authority"],
        message: "Hãy chọn vai trò của người đã xác minh có thẩm quyền.",
      });
    if (
      value.authority !== "yes" &&
      (value.direct !== "unknown" ||
        value.response !== "unknown" ||
        value.meeting !== "unknown" ||
        value.booked)
    )
      ctx.addIssue({
        code: "custom",
        path: ["authority"],
        message:
          "Chỉ ghi nhận liên hệ, phản hồi hoặc hẹn gặp của người đã xác minh có thẩm quyền.",
      });
    if (value.booked && value.meeting === "no")
      ctx.addIssue({
        code: "custom",
        path: ["meeting"],
        message: "Hẹn đã chốt cần khả năng gặp được xác nhận.",
      });
  });
export type DecisionProfile = z.infer<typeof decisionProfileSchema>;
export const emptyDecision = decisionProfileSchema.parse({});
export type DecisionStage = keyof typeof decisionStages;
type Evidence = z.infer<typeof evidence>;
const weights = {
  authority: 30,
  direct: 25,
  response: 15,
  meeting: 15,
  simple: 10,
  address: 5,
} as const;
export const decisionFactorLabels: Record<keyof typeof weights, string> = {
  authority: "Xác định người có quyền quyết định",
  direct: "Kênh trực tiếp với người quyết định",
  response: "Phản hồi từ người quyết định",
  meeting: "Có thể hẹn gặp trình bày dự án",
  simple: "Cơ cấu quyết định đơn giản đã xác minh",
  address: "Địa chỉ cửa hàng hợp lệ",
};
export type DecisionFactor = {
  key: keyof typeof weights;
  evidence: Evidence;
  points: number | null;
  weight: number;
};

export function decisionScores(
  profile: DecisionProfile,
  contactRecorded: boolean,
  validAddress: boolean,
  restricted: boolean,
) {
  const authorized = profile.authority === "yes";
  const evidenceFor: Record<keyof typeof weights, Evidence> = {
    authority: profile.authority,
    direct: authorized ? profile.direct : "unknown",
    response: authorized ? profile.response : "unknown",
    meeting: authorized
      ? profile.booked
        ? "yes"
        : profile.meeting
      : "unknown",
    simple: profile.simple,
    address: validAddress ? "yes" : "unknown",
  };
  const decisionFactors = (
    Object.keys(weights) as (keyof typeof weights)[]
  ).map((key): DecisionFactor => {
    const evidence = evidenceFor[key];
    const weight = weights[key];
    return {
      key,
      weight,
      evidence,
      points: evidence === "unknown" ? null : evidence === "yes" ? weight : 0,
    };
  });
  const decisionEvidenceCompleteness = decisionFactors.reduce(
    (sum, factor) => sum + (factor.evidence === "unknown" ? 0 : factor.weight),
    0,
  );
  const decisionMakerAccessibilityScore = decisionEvidenceCompleteness
    ? decisionFactors.reduce((sum, factor) => sum + (factor.points ?? 0), 0)
    : null;
  const decisionStage: DecisionStage = profile.declined
    ? "declined"
    : restricted
      ? "restricted"
      : authorized && profile.booked
        ? "appointment"
        : authorized && profile.response === "yes"
          ? "discussed"
          : authorized && profile.direct === "yes"
            ? "direct"
            : authorized
              ? "identified"
              : profile.role === "owner" || profile.role === "manager"
                ? "roleKnown"
                : contactRecorded
                  ? "store"
                  : "unverified";
  const hasPriorityEvidence =
    authorized &&
    [profile.direct, profile.response, evidenceFor.meeting].some(
      (item) => item !== "unknown",
    );
  return {
    decisionFactors,
    decisionMakerAccessibilityScore,
    decisionEvidenceCompleteness,
    decisionStage,
    hasPriorityEvidence,
  };
}
