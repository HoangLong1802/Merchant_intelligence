import { fold } from "../import/axio.ts";
import { pii, type Knowledge } from "./analyst.ts";
import type { PlatformContext } from "./platform-context.ts";

const knowledgePriority = [
  "policy",
  "benefits",
  "model",
  "creators",
  "barriers",
  "objections",
  "criteria",
  "target",
  "process",
  "cases",
] as const;
const factsPriority = [
  "commercialPolicy",
  "limitations",
  "advantages",
  "payments",
  "creators",
  "merchantCases",
  "commission",
  "brand",
  "stability",
  "activeUsers",
] as const;
const categories = [
  ["Cafe", /\b(cafe|ca phe|coffee)\b/u],
  ["Trà sữa", /\btra sua\b/u],
  ["Nhà hàng", /\bnha hang\b/u],
  ["Quán ăn", /\bquan an\b/u],
  ["Spa", /\bspa\b/u],
  ["Barber", /\b(barber|cat toc)\b/u],
  ["Karaoke", /\bkaraoke\b/u],
  ["Giải trí", /\bgiai tri\b/u],
] as const;
const comparable = (text: string) =>
  fold(text)
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
function duplicate(value: string, selected: string[]) {
  const source = comparable(value);
  const words = new Set(source.split(" "));
  return selected.some((item) => {
    const other = comparable(item);
    if (
      source === other ||
      (Math.min(source.length, other.length) >= 28 &&
        (source.includes(other) || other.includes(source)))
    )
      return true;
    const unique = new Set(other.split(" "));
    const overlap = [...words].filter((term) => unique.has(term)).length;
    return overlap / (words.size + unique.size - overlap) >= 0.82;
  });
}
export function approvedContext(
  knowledge: Knowledge,
  platform: PlatformContext,
  category?: string,
  deep = false,
) {
  const candidates = [
    ...factsPriority.flatMap((key) => {
      const fact = platform.facts[key];
      return fact?.status === "verified" && fact.share
        ? [
            {
              key,
              text: fact.text,
              policy: key === "commercialPolicy" || key === "limitations",
            },
          ]
        : [];
    }),
    ...knowledgePriority.flatMap((key) => {
      const note = knowledge.notes[key];
      return note?.verified && note.share
        ? [{ key, text: note.text, policy: key === "policy" }]
        : [];
    }),
  ];
  const selected: string[] = [];
  const limit = category ? (deep ? 560 : 260) : 2600;
  for (const { text, policy } of candidates) {
    if (pii.test(text)) continue;
    const values = policy
      ? [text]
      : [
          ...new Intl.Segmenter("vi", { granularity: "sentence" }).segment(
            text,
          ),
        ].map((item) => item.segment);
    for (const value of values) {
      const item = value.trim().replace(/\s+/gu, " ");
      const tagged = categories.filter(([, match]) =>
        match.test(comparable(item)),
      );
      if (
        category &&
        tagged.length &&
        !tagged.some(([label]) => label === category)
      )
        continue;
      if (
        !item ||
        selected.join("\n").length + item.length + 1 > limit ||
        duplicate(item, selected)
      )
        continue;
      selected.push(item);
    }
  }
  return selected;
}
