import { z } from "zod";

export const briefLimits = {
  summary: 160,
  target: 80,
  strategy: 160,
  item: 100,
  question: 140,
  step: 120,
  next: 100,
  openingWords: 50,
} as const;

const words = (value: string) => value.trim().split(/\s+/u).filter(Boolean);
export const briefSchema = z.strictObject({
  quickSummary: z.string().max(briefLimits.summary),
  targetDecisionMaker: z.string().max(briefLimits.target),
  approachStrategy: z.string().max(briefLimits.strategy),
  opportunities: z.array(z.string().max(briefLimits.item)).max(3),
  barriers: z.array(z.string().max(briefLimits.item)).max(2),
  openingScript: z
    .string()
    .max(1000)
    .refine((text) => words(text).length <= briefLimits.openingWords),
  discoveryQuestions: z.array(z.string().max(briefLimits.question)).max(2),
  closingStrategy: z.array(z.string().max(briefLimits.step)).max(3),
  nextAction: z.string().max(briefLimits.next),
});
export type Brief = z.infer<typeof briefSchema>;

export const groqBriefSchema = z.strictObject({
  quickSummary: z.string(),
  targetDecisionMaker: z.string(),
  approachStrategy: z.string(),
  opportunities: z.array(z.string()),
  barriers: z.array(z.string()),
  openingScript: z.string(),
  discoveryQuestions: z.array(z.string()),
  closingStrategy: z.array(z.string()),
  nextAction: z.string(),
});
export function conciseText(value: string, maximum: number) {
  const simple = value.trim().replace(/\s+/gu, " ");
  if (simple.length <= maximum) return simple;
  const prefix = simple.slice(0, maximum - 1).replace(/[\uD800-\uDBFF]$/u, "");
  const space = prefix.lastIndexOf(" ");
  return (space > maximum / 2 ? prefix.slice(0, space) : prefix) + "…";
}
export function conciseBrief(value: Brief): Brief {
  const list = (items: string[], count: number, length: number) =>
    [
      ...new Set(
        items.map((item) => conciseText(item, length)).filter(Boolean),
      ),
    ].slice(0, count);
  return {
    quickSummary: conciseText(value.quickSummary, briefLimits.summary),
    targetDecisionMaker: conciseText(
      value.targetDecisionMaker,
      briefLimits.target,
    ),
    approachStrategy: conciseText(value.approachStrategy, briefLimits.strategy),
    opportunities: list(value.opportunities, 3, briefLimits.item),
    barriers: list(value.barriers, 2, briefLimits.item),
    openingScript: conciseText(
      words(value.openingScript).slice(0, briefLimits.openingWords).join(" "),
      1000,
    ),
    discoveryQuestions: list(value.discoveryQuestions, 2, briefLimits.question),
    closingStrategy: list(value.closingStrategy, 3, briefLimits.step),
    nextAction: conciseText(value.nextAction, briefLimits.next),
  };
}

export const briefSections = [
  ["Nên gặp ai?", "targetDecisionMaker"],
  ["Tiếp cận thế nào?", "approachStrategy"],
  ["Cơ hội hợp tác", "opportunities"],
  ["Rào cản cần lưu ý", "barriers"],
  ["Lời mở đầu", "openingScript"],
  ["Câu hỏi khám phá", "discoveryQuestions"],
  ["Đề xuất và chốt bước tiếp theo", "closingStrategy"],
  ["Việc cần làm tiếp", "nextAction"],
] as const;
