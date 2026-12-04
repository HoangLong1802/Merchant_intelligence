import { contextualScores } from "../src/features/merchants/hybrid-contract.ts";
import {
  preliminaryAssessment,
  hybridAssessment,
} from "../src/features/merchants/hybrid-scoring.ts";
import {
  decisionProfileSchema,
  emptyDecision,
} from "../src/features/merchants/decision-access.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  priorityBand,
  scoreMerchant,
} from "../src/features/merchants/scoring.ts";
import {
  platformSchema,
  scenarioProbability,
} from "../src/features/ai-pilot/platform-context.ts";

const base = { category: "Cafe", area: "Hồ Chí Minh", status: "new" };
const address = "12 Đường Ví Dụ, Phường Gia Định, Hồ Chí Minh";

test("scoring-v4 giữ mẫu số 100 và tách cận bất định khi thiếu bằng chứng", () => {
  const input = {
    ...base,
    axio: {
      rating: 4.8,
      reviews: 21,
      phone: "0912345678",
      zalo: "https://zalo.me/0912345678",
      address,
    },
  };
  const score = scoreMerchant(input);
  assert.deepEqual(
    scoreMerchant({ ...input, category: "Quán cà phê espresso" }),
    score,
  );
  assert.equal(score.dataCompleteness, 25);
  assert.equal(score.businessFitScore, 21.7);
  assert.equal(score.fitUpperBound, 96.7);
  assert.equal(score.contactDataScore, 60);
  assert.equal(score.decisionMakerAccessibilityScore, 5);
  assert.equal(score.priorityScore, null);
  assert.equal(score.priorityLevel, null);
  assert.equal(
    score.scoreFactors.find((factor) => factor.key === "growth")?.state,
    "unknown",
  );
  const confirmedAbsent = scoreMerchant({
    ...input,
    scoringEvidence: { customerGrowth: false },
  });
  assert.equal(confirmedAbsent.dataCompleteness, 45);
  assert.equal(confirmedAbsent.businessFitScore, score.businessFitScore);
  assert.equal(confirmedAbsent.fitUpperBound, 76.7);
  assert.equal(
    confirmedAbsent.scoreFactors.find((factor) => factor.key === "growth")
      ?.state,
    "negative",
  );
  const empty = scoreMerchant({
    category: "Chưa phân loại",
    area: "",
    status: "new",
  });
  assert.equal(empty.businessFitScore, null);
  assert.equal(
    scoreMerchant({ ...base, category: "Chưa phân loại" }, ["Khác"])
      .businessFitScore,
    null,
  );
  assert.equal(empty.fitUpperBound, 100);
  assert.equal(empty.priorityLevel, null);
  assert.equal(empty.dataConfidence, "insufficient");
});

test("rating ít mẫu bị kéo về prior và review bão hòa, không tạo nhu cầu", () => {
  const sparse = scoreMerchant({ ...base, axio: { rating: 5, reviews: 1 } });
  const dense = scoreMerchant({ ...base, axio: { rating: 5, reviews: 300 } });
  const more = scoreMerchant({ ...base, axio: { rating: 5, reviews: 50000 } });
  const points = (record: typeof sparse, key: string) =>
    record.scoreFactors.find((f) => f.key === key)?.points;
  assert.ok((points(sparse, "rating") ?? 0) < (points(dense, "rating") ?? 0));
  assert.equal(points(dense, "reviews"), 5);
  assert.equal(points(more, "reviews"), 5);
  assert.equal(points(more, "growth"), null);
});

test("liên hệ hợp lệ khác đã xác minh, lịch sử từ chối chặn tiếp cận", () => {
  const input = {
    ...base,
    axio: {
      phone: "0000000000",
      hotline: "19001234",
      facebook: "https://facebook.com/",
      zalo: "https://example.invalid/account",
      email: "invalid@example",
      address: "Hồ Chí Minh",
    },
    aiVerifiedObjections: ["timing", "policy", "timing"],
  };
  const scored = scoreMerchant(
    {
      ...input,
      verifiedContactChannels: ["phone"],
      contactEvidence: { verifiedOn: new Date("2026-10-01") },
    },
    [],
    new Date("2026-12-04"),
  );
  assert.equal(scored.contactDataScore, 30);
  assert.equal(scored.contactReadiness.freshness, "recent");
  assert.equal(scored.contactReadiness.decisionMaker, "unknown");
  assert.equal(
    scored.contactFactors.find((f) => f.key === "phone")?.status,
    "verified",
  );
  assert.deepEqual(
    scored.scoreObjections.map((item) => item.points),
    [3, 0],
  );
  const restricted = scoreMerchant({
    ...input,
    outreach: { attempts: 2, refused: true, lastOutcome: "no-response" },
  });
  assert.equal(restricted.contactDataScore, 30);
  assert.equal(restricted.priorityLevel, null);
  assert.equal(restricted.scoreRestricted, true);
  assert.deepEqual([85, 84, 70, 69, 50, 49, 30, 29].map(priorityBand), [
    "P1",
    "P2",
    "P2",
    "P3",
    "P3",
    "P4",
    "P4",
    "P5",
  ]);
});

test("kịch bản cần ba giả định rõ ràng, thông tin chưa xác minh không được chia sẻ", () => {
  assert.equal(scenarioProbability(platformSchema.parse({}).scenario), null);
  assert.equal(
    scenarioProbability({ contact: 50, interest: 40, signing: 20 }),
    4,
  );
  assert.equal(
    platformSchema.safeParse({
      facts: {
        brand: {
          text: "Fixture",
          source: "Fixture",
          updatedOn: "2026-12-04",
          status: "unverified",
          share: true,
        },
      },
    }).success,
    false,
  );
  assert.equal(
    platformSchema.safeParse({ scenario: { contact: 90, interest: 50 } })
      .success,
    false,
  );
});

const maker = (fields: Partial<typeof emptyDecision>) =>
  decisionProfileSchema.parse(fields);
const store = { ...base, axio: { hotline: "19001234", address } };

test("hotline chỉ chứng minh kênh cửa hàng, không suy diễn chủ", () => {
  const score = scoreMerchant(store);
  assert.equal(score.decisionMakerAccessibilityScore, 5);
  assert.equal(score.decisionEvidenceCompleteness, 5);
  assert.equal(score.decisionStage, "store");
  assert.equal(score.priorityLevel, null);
  assert.equal(
    score.decisionFactors.find((f) => f.key === "authority")?.points,
    null,
  );
});

test("Zalo nhân viên cùng số chỉ được tính một lần trong dữ liệu liên hệ", () => {
  const score = scoreMerchant({
    ...base,
    axio: {
      phone: "0912345678",
      zalo: "https://zalo.me/%2B84912345678",
      address,
    },
    decisionProfile: maker({ role: "staff" }),
  });
  assert.equal(score.contactDataScore, 60);
  assert.equal(
    score.contactFactors.find((f) => f.key === "zalo")?.status,
    "same-contact",
  );
  assert.equal(score.decisionMakerAccessibilityScore, 5);
  assert.equal(score.decisionEvidenceCompleteness, 5);
  assert.equal(score.priorityLevel, null);
});

test("chủ có liên hệ trực tiếp đã xác minh, hỗ trợ xếp hạng qua bằng chứng", () => {
  const score = scoreMerchant({
    ...store,
    decisionProfile: maker({ role: "owner", authority: "yes", direct: "yes" }),
  });
  assert.equal(score.decisionMakerAccessibilityScore, 60);
  assert.equal(score.decisionEvidenceCompleteness, 60);
  assert.equal(score.decisionStage, "direct");
  assert.equal(score.priorityLevel, "P4");
});

test("chuỗi cần qua trụ sở vẫn chờ xác minh thẩm quyền của đầu mối", () => {
  const score = scoreMerchant({
    ...store,
    decisionProfile: maker({ scope: "head-office", businessModel: "chain" }),
  });
  assert.equal(score.decisionMakerAccessibilityScore, 5);
  assert.equal(score.decisionStage, "store");
  assert.equal(score.priorityLevel, null);
});

test("quản lý không có quyền quyết định là bằng chứng đã kiểm tra", () => {
  const score = scoreMerchant({
    ...store,
    decisionProfile: maker({ role: "manager", authority: "no" }),
  });
  assert.equal(score.decisionMakerAccessibilityScore, 5);
  assert.equal(score.decisionEvidenceCompleteness, 35);
  assert.equal(score.decisionStage, "roleKnown");
  assert.equal(
    score.decisionFactors.find((f) => f.key === "authority")?.points,
    0,
  );
  assert.equal(score.priorityLevel, null);
  assert.equal(
    decisionProfileSchema.safeParse({
      role: "manager",
      authority: "no",
      direct: "yes",
    }).success,
    false,
  );
});

test("hẹn gặp đã chốt chỉ tăng tiêu chí gặp một lần, từ chối thì dừng", () => {
  const profile = maker({
    role: "owner",
    authority: "yes",
    direct: "yes",
    response: "yes",
    booked: true,
  });
  const score = scoreMerchant({ ...store, decisionProfile: profile });
  assert.equal(score.decisionMakerAccessibilityScore, 90);
  assert.equal(score.decisionEvidenceCompleteness, 90);
  assert.equal(score.decisionStage, "appointment");
  const refused = scoreMerchant({
    ...store,
    decisionProfile: { ...profile, declined: true },
  });
  assert.equal(refused.decisionStage, "declined");
  assert.equal(refused.priorityLevel, null);
  assert.equal(refused.scoreRestricted, true);
});

test("Hybrid cân trọng số, giữ bất định và chặn hồ sơ hạn chế", () => {
  const sparse = scoreMerchant({
    category: "Indefinido",
    area: "",
    status: "new",
    axio: {},
  });
  const unknown = preliminaryAssessment(sparse, false, false);
  assert.equal(unknown.signingPotentialScore, null);
  assert.equal(unknown.contactabilityScore, null);

  const base = scoreMerchant({
    category: "Cafe",
    area: "",
    status: "new",
    axio: { phone: "0901234567", rating: 4.4, reviews: 24 },
  });
  const rule = preliminaryAssessment(base, true, false);
  assert.equal(base.decisionMakerAccessibilityScore, null);
  assert.equal(rule.contactabilityScore, 58);
  assert.equal(rule.priorityLevel, null);

  const raw = {
    businessFitScore: 81,
    contactabilityScore: 70,
    signingPotentialScore: 77,
    contactabilityRange: { low: 45, high: 90 },
    signingPotentialRange: { low: 55, high: 90 },
  };
  const model = contextualScores.parse(raw);
  const hybrid = hybridAssessment(rule, model, "Trung bình", 0.4, base);
  assert.equal(hybrid.source, "hybrid");
  assert.equal(hybrid.contactabilityScore, 65.2);
  assert.equal(
    hybrid.contactabilityRange?.low,
    Math.round((0.4 * rule.contactabilityRange!.low + 0.6 * 45) * 10) / 10,
  );
  assert.equal(
    hybridAssessment(rule, model, "Thấp", 0.4, base).priorityLevel,
    null,
  );
  assert.equal(hybridAssessment(rule, model, "Cao", 1, base), rule);
  assert.deepEqual(
    hybridAssessment(unknown, model, "Trung bình", 0.4, sparse)
      .contactabilityRange,
    model.contactabilityRange,
  );
  assert.equal(
    contextualScores.safeParse({
      ...raw,
      contactabilityRange: { low: 71, high: 90 },
    }).success,
    false,
  );
  assert.equal(
    contextualScores.safeParse({ ...raw, businessFitScore: 101 }).success,
    false,
  );
  assert.equal(
    contextualScores.safeParse({ ...raw, contactabilityScore: null }).success,
    false,
  );
  const blocked = { ...base, scoreRestricted: true };
  assert.equal(
    hybridAssessment(rule, model, "Cao", 0.4, blocked).contactabilityScore,
    null,
  );
  assert.equal(
    hybridAssessment(rule, model, "Cao", 0.4, blocked).priorityLevel,
    null,
  );
});
