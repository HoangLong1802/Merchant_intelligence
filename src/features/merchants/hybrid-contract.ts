import { z } from "zod";

const numberScore = z.number().min(0).max(100);

const range = z.strictObject({ low: numberScore, high: numberScore });
export const contextualScores = z
  .strictObject({
    businessFitScore: numberScore.nullable(),
    contactabilityScore: numberScore.nullable(),
    signingPotentialScore: numberScore.nullable(),
    contactabilityRange: range.nullable(),
    signingPotentialRange: range.nullable(),
  })
  .refine((scoring) =>
    [
      [scoring.contactabilityScore, scoring.contactabilityRange],
      [scoring.signingPotentialScore, scoring.signingPotentialRange],
    ].every(([value, limits]) =>
      value === null
        ? limits === null
        : typeof value === "number" &&
          limits !== null &&
          typeof limits !== "number" &&
          limits.low <= value &&
          value <= limits.high,
    ),
  );
export type ContextualScores = z.infer<typeof contextualScores>;
