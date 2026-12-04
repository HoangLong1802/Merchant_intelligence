import type { ContextualScores } from "./hybrid-contract.ts";
import { priorityBand, type Priority, type Scoring } from "./scoring.ts";

export const hybridVersion = "hybrid-v1";
const scoreKeys = [
  "businessFitScore",
  "contactabilityScore",
  "signingPotentialScore",
] as const;
type Confidence = "Thấp" | "Trung bình" | "Cao";
export type Assessment = ContextualScores & {
  source: "rule" | "hybrid";
  priorityLevel: Priority | null;
  priorityScore: number | null;
  confidenceLevel: Confidence;
};

const round = (value: number) => Math.round(value * 10) / 10;
type Signal = readonly [number | null, number];
function preliminary(signals: Signal[]) {
  const possible = signals.reduce((sum, [, weight]) => sum + weight, 0);
  const known = signals.reduce(
    (sum, [value, weight]) => sum + (value === null ? 0 : weight),
    0,
  );
  // A neutral prior tempers both sparse positive and sparse negative signals.
  const prior = 20;
  const sum = signals.reduce(
    (total, [value, weight]) => total + (value ?? 0) * weight,
    prior * 50,
  );
  const score = round(sum / (known + prior));
  const uncertainty = possible ? 50 * (1 - known / possible) : 50;
  return {
    score,
    known,
    limits: {
      low: round(Math.max(0, score - uncertainty)),
      high: round(Math.min(100, score + uncertainty)),
    },
  };
}

export function preliminaryAssessment(
  base: Scoring,
  hasWebsite: boolean,
  hasSocial: boolean,
): Assessment {
  const factor = (key: string) => {
    const match = base.scoreFactors.find((entry) => entry.key === key);
    return match?.points == null ? null : (100 * match.points) / match.weight;
  };
  const has = (key: string) =>
    base.contactFactors.some((entry) => entry.key === key && entry.points > 0);
  const industry = factor("industry");
  const industrySignal = industry === null ? null : industry > 0 ? 78 : 35;
  const presence = hasWebsite || hasSocial ? 70 : null;
  const fit = preliminary([
    [industrySignal, 35],
    [factor("rating"), 10],
    [factor("reviews"), 5],
    [presence, 10],
    [null, 40],
  ]);
  const route = preliminary([
    [has("phone") || has("zalo") ? 65 : null, 20],
    [has("address") ? 65 : null, 15],
    [has("facebook") || has("email") || hasWebsite ? 60 : null, 10],
    [null, 55],
  ]);
  const signing = preliminary([
    [industrySignal, 25],
    [factor("rating"), 10],
    [factor("reviews"), 5],
    [presence, 5],
    [null, 55],
  ]);
  return {
    source: "rule",
    businessFitScore: fit.known ? fit.score : null,
    contactabilityScore:
      route.known && !base.scoreRestricted ? route.score : null,
    contactabilityRange:
      route.known && !base.scoreRestricted ? route.limits : null,
    signingPotentialScore: signing.known ? signing.score : null,
    signingPotentialRange: signing.known ? signing.limits : null,
    // Axio alone does not establish access to the decision maker.
    priorityLevel: base.priorityLevel,
    priorityScore: base.priorityScore,
    confidenceLevel: "Thấp",
  };
}

export function hybridAssessment(
  preliminary: Assessment,
  ai: ContextualScores,
  confidence: Confidence,
  ruleWeight: number,
  base: Scoring,
): Assessment {
  if (ruleWeight === 1 || scoreKeys.every((key) => ai[key] === null))
    return preliminary;
  const blend = (rule: number | null, model: number | null) => {
    if (rule === null || ruleWeight === 0) return model ?? rule;
    if (model === null) return rule;
    return round(rule * ruleWeight + model * (1 - ruleWeight));
  };
  const blendRange = (
    rule: ContextualScores["contactabilityRange"],
    model: ContextualScores["contactabilityRange"],
  ) =>
    rule && model
      ? {
          low: blend(rule.low, model.low)!,
          high: blend(rule.high, model.high)!,
        }
      : (rule ?? model);
  const businessFitScore = blend(
    preliminary.businessFitScore,
    ai.businessFitScore,
  );
  const contactabilityScore = blend(
    preliminary.contactabilityScore,
    ai.contactabilityScore,
  );
  const signingPotentialScore = blend(
    preliminary.signingPotentialScore,
    ai.signingPotentialScore,
  );
  const canRank =
    !base.scoreRestricted &&
    ai.signingPotentialScore !== null &&
    ai.contactabilityScore !== null &&
    confidence !== "Thấp";
  const priorityScore =
    canRank && signingPotentialScore !== null && contactabilityScore !== null
      ? round(0.65 * signingPotentialScore + 0.35 * contactabilityScore)
      : base.scoreRestricted
        ? null
        : base.priorityScore;
  const band = priorityScore === null ? null : priorityBand(priorityScore);
  return {
    source: "hybrid",
    businessFitScore,
    contactabilityScore: base.scoreRestricted ? null : contactabilityScore,
    signingPotentialScore,
    contactabilityRange: base.scoreRestricted
      ? null
      : blendRange(preliminary.contactabilityRange, ai.contactabilityRange),
    signingPotentialRange: blendRange(
      preliminary.signingPotentialRange,
      ai.signingPotentialRange,
    ),
    priorityScore,
    priorityLevel:
      canRank &&
      band === "P1" &&
      (confidence !== "Cao" ||
        base.contactReadiness.decisionMaker !== "verified")
        ? "P2"
        : band,
    confidenceLevel: confidence,
  };
}

export const hybridContextVersion = (
  knowledge: number,
  platform: number,
  weight: number,
  model: string,
  version: string,
) => [hybridVersion, knowledge, platform, weight, model, version].join("/");
