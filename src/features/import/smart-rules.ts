import {
  fields,
  fold,
  type Axio,
  type ParsedRow,
  type Mapping,
} from "./axio.ts";

const safeFields = [
  "phone",
  "phoneType",
  "zalo",
  "website",
  "email",
  "emailStatus",
  "otherEmail",
  "hotline",
  "rating",
  "reviews",
  "maps",
  "latitude",
  "longitude",
  "technology",
  "pixel",
  "facebook",
  "instagram",
  "linkedin",
  "tiktok",
  "youtube",
  "twitter",
  "address",
] as const;
type Existing = {
  id: string;
  axio?: Axio;
  verifiedFields?: string[];
  verifiedAt?: unknown;
};
export type Decision = {
  kind: "new" | "update" | "exact" | "possible" | "warning" | "invalid";
  target?: string;
  patch: Axio;
  warnings: string[];
};
const absent = (value: unknown) =>
  value === undefined || value === null || value === "";
const strong = (reasons: string[]) =>
  !reasons.includes("Khác địa chỉ · có thể là chi nhánh") &&
  reasons.some((reason) =>
    ["Place ID", "Tên và địa chỉ", "Google Maps URL"].includes(reason),
  );
export function classify(
  row: ParsedRow,
  existing: ReadonlyMap<string, Existing>,
): Decision {
  const warnings = [...row.issues];
  if (!row.data.name) return { kind: "invalid", patch: {}, warnings };
  const strongMatches = row.matches.filter((match) => strong(match.reasons));
  const databaseMatches = strongMatches.filter((match) =>
    existing.has(match.id),
  );
  const confirmed = databaseMatches.length
    ? databaseMatches
    : strongMatches.every((match) => match.reasons.includes("Tên và địa chỉ"))
      ? strongMatches.slice(0, 1)
      : strongMatches;
  if (confirmed.length === 1) {
    const target = confirmed[0].id;
    const merchant = existing.get(target);
    if (!merchant) return { kind: "exact", target, patch: {}, warnings };
    const patch = Object.fromEntries(
      safeFields.flatMap((field) => {
        const incoming = row.data[field];
        const previous = merchant.axio?.[field];
        if (absent(incoming)) return [];
        if (!absent(previous)) {
          if (previous !== incoming) warnings.push("Xung đột " + fields[field]);
          return [];
        }
        if (
          merchant.verifiedAt ||
          merchant.verifiedFields?.includes(field) ||
          merchant.verifiedFields?.includes("axio." + field)
        )
          return [];
        return [[field, incoming]];
      }),
    ) as Axio;
    return {
      kind: Object.keys(patch).length ? "update" : "exact",
      target,
      patch,
      warnings,
    };
  }
  if (row.matches.length) return { kind: "possible", patch: {}, warnings };
  return { kind: warnings.length ? "warning" : "new", patch: {}, warnings };
}
export function summarizeDecisions(
  rows: Decision[],
  kept: ReadonlySet<number>,
  numbers: number[],
) {
  return {
    valid: rows.filter(
      (row) =>
        row.kind === "new" || row.kind === "update" || row.kind === "exact",
    ).length,
    duplicate: rows.filter(
      (row) => row.kind === "exact" || row.kind === "possible",
    ).length,
    incomplete: rows.filter((row) => row.warnings.length).length,
    imported: rows.filter(
      (row, index) =>
        row.kind === "new" ||
        row.kind === "warning" ||
        (row.kind === "possible" && kept.has(numbers[index])),
    ).length,
    updated: new Set(
      rows.filter((row) => row.kind === "update").map((row) => row.target),
    ).size,
    warnings: rows.filter((row) => row.warnings.length).length,
    failed: rows.filter((row) => row.kind === "invalid").length,
    possible: rows.filter((row) => row.kind === "possible").length,
    exact: rows.filter((row) => row.kind === "exact").length,
  };
}
export function reuseTemplate(
  headers: string[],
  oldHeaders: string[],
  oldMapping: Mapping,
  fallback: Mapping,
): Mapping {
  const result = { ...fallback };
  const normalized = headers.map(fold);
  for (const [key, index] of Object.entries(oldMapping)) {
    const header = oldHeaders[index];
    if (!header) continue;
    const hits = normalized.flatMap((value, i) =>
      value === fold(header) ? [i] : [],
    );
    if (hits.length !== 1) continue;
    const field = key as keyof Mapping;
    const collision = (Object.keys(result) as (keyof Mapping)[]).find(
      (other) => other !== field && result[other] === hits[0],
    );
    if (collision) delete result[collision];
    result[field] = hits[0];
  }
  return result;
}
