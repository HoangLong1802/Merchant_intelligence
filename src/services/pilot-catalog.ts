import "server-only";
import { Types } from "mongoose";
import {
  displayScores,
  portfolioHybridContext,
  refreshScores,
} from "@/services/merchant-scoring";
import { pilotContext } from "@/services/local-pilot";
import { models } from "@/models";
import { fold, identity, type Candidate } from "@/features/import/axio";
import { geoFields, type GeoField } from "@/features/merchants/geography";
import {
  contactFilters,
  summarize,
  type BatchSummary,
  type Filters,
  type Merchant,
  type geoFilterSchema,
} from "@/features/merchants/catalog";
import type { z } from "zod";
type RecordData = Omit<Merchant, "id" | "batchId" | "aiAt"> & {
  aiAt?: Date;
  displayScores?: Merchant["assessment"];
  _id: Types.ObjectId;
  updatedAt?: Date;
  batchId?: Types.ObjectId;
  identity?: Candidate["identity"];
};
type BatchRecord = {
  _id: Types.ObjectId;
  filename?: string;
  source: string;
  contributor?: string;
  createdAt: Date;
  status: string;
  rowCount: number;
  stats?: Pick<
    BatchSummary,
    | "valid"
    | "duplicate"
    | "incomplete"
    | "imported"
    | "updated"
    | "warnings"
    | "failed"
  >;
  headers?: string[];
};
const docToMerchant = (doc: RecordData): Merchant => ({
  id: String(doc._id),
  updatedAt: doc.updatedAt?.toISOString(),
  assessment: doc.displayScores,
  businessFitScore: doc.businessFitScore,
  fitUpperBound: doc.fitUpperBound,
  contactDataScore: doc.contactDataScore,
  decisionMakerAccessibilityScore: doc.decisionMakerAccessibilityScore,
  decisionEvidenceCompleteness: doc.decisionEvidenceCompleteness,
  decisionStage: doc.decisionStage,
  decisionFactors: doc.decisionFactors,
  decisionProfile: doc.decisionProfile,
  decisionRevision: doc.decisionRevision,
  contactReadiness: doc.contactReadiness,
  priorityScore: doc.priorityScore,
  priorityLevel: doc.priorityLevel,
  dataConfidence: doc.dataConfidence,
  dataCompleteness: doc.dataCompleteness,
  scoreFactors: doc.scoreFactors,
  contactFactors: doc.contactFactors,
  scoreObjections: doc.scoreObjections,
  scoreRestricted: doc.scoreRestricted,
  scoringVersion: doc.scoringVersion,
  aiAt: doc.aiAt?.toISOString(),
  code: doc.code,
  name: doc.name,
  category: doc.category,
  area: doc.area,
  status: doc.status,
  source: doc.source,
  batchId: doc.batchId?.toString(),
  sourceRow: doc.sourceRow,
  duplicateReview: doc.duplicateReview,
  importWarnings: doc.importWarnings,
  axio: doc.axio,
  geography: doc.geography,
});
export async function batchesFor(workspaceId: Types.ObjectId) {
  const docs = await models.ImportBatch.find({ workspaceId })
    .sort({ createdAt: -1, _id: -1 })
    .lean<BatchRecord[]>();
  return docs.map((doc): BatchSummary => ({
    id: String(doc._id),
    label: doc.filename ?? doc.source,
    date: doc.createdAt.toISOString(),
    status: doc.status,
    rowCount: doc.rowCount,
    valid: doc.stats?.valid ?? 0,
    duplicate: doc.stats?.duplicate ?? 0,
    incomplete: doc.stats?.incomplete ?? 0,
    imported: doc.stats?.imported ?? 0,
    source: doc.source,
    contributor: doc.contributor,
    updated: doc.stats?.updated,
    warnings: doc.stats?.warnings,
    failed: doc.stats?.failed,
  }));
}
export async function visibleMerchants(workspaceId: Types.ObjectId) {
  const completed = await models.ImportBatch.distinct("_id", {
    workspaceId,
    status: "completed",
  });
  return {
    workspaceId,
    $or: [{ batchId: { $exists: false } }, { batchId: { $in: completed } }],
  };
}
function unique(values: (string | undefined)[]) {
  return [...new Set(values.filter((v): v is string => Boolean(v)))].sort(
    (a, b) => a.localeCompare(b, "vi"),
  );
}
type GeoFilters = z.infer<typeof geoFilterSchema>;
export function geoConstraints(
  f: GeoFilters,
  fields: readonly GeoField[] = geoFields,
) {
  return Object.fromEntries(
    fields
      .filter((field) => f[field].length)
      .map((field) => ["geography.keys." + field, { $in: f[field] }]),
  );
}
export async function geoOptions(
  workspaceId: Types.ObjectId,
  filters: GeoFilters,
) {
  const base = await visibleMerchants(workspaceId);
  const entries = await Promise.all(
    geoFields.map(async (field, index) => {
      const key = "geography.keys." + field;
      const options = await models.Merchant.aggregate<{
        key: string;
        label: string;
        count: number;
      }>([
        {
          $match: {
            ...base,
            ...geoConstraints(filters, geoFields.slice(0, index)),
            [key]: { $type: "string" },
          },
        },
        {
          $group: {
            _id: "$" + key,
            label: { $min: "$geography." + field },
            count: { $sum: 1 },
          },
        },
        { $project: { _id: 0, key: "$_id", label: 1, count: 1 } },
      ]);
      return [
        field,
        options.sort((a, b) => a.label.localeCompare(b.label, "vi")),
      ] as const;
    }),
  );
  return Object.fromEntries(entries) as Record<
    GeoField,
    { key: string; label: string; count: number }[]
  >;
}
export async function catalogQuery(f: Filters, workspaceId: Types.ObjectId) {
  const [base, context] = await Promise.all([
    visibleMerchants(workspaceId),
    portfolioHybridContext(workspaceId),
  ]);
  const assessment = displayScores(context);
  const constraints: Record<string, unknown>[] = [base];
  const filters: Record<string, unknown> = geoConstraints(f);
  if (f.aiStatus) filters.aiAt = { $exists: f.aiStatus === "analyzed" };
  if (f.importedFrom || f.importedTo) {
    const after = f.importedFrom
      ? new Date(f.importedFrom + "T00:00:00+07:00")
      : undefined;
    const before = f.importedTo
      ? new Date(
          new Date(f.importedTo + "T00:00:00+07:00").getTime() + 86400000,
        )
      : undefined;
    const matches = await models.ImportBatch.distinct("_id", {
      workspaceId,
      status: "completed",
      createdAt: {
        ...(after && { $gte: after }),
        ...(before && { $lt: before }),
      },
    });
    constraints.push({ batchId: { $in: matches } });
  }
  const priority = {
    high: "P1",
    potential: "P2",
    verify: "P3",
    low: "P4",
    veryLow: "P5",
  } as const;
  if (f.decisionStage) filters.decisionStage = f.decisionStage;
  const scoreField = (key: string) => ({
    $getField: { field: key, input: assessment },
  });
  const scoreMatch = (operator: "$gte" | "$eq", key: string, value: unknown) =>
    constraints.push({
      $expr: { [operator]: [{ $ifNull: [scoreField(key), null] }, value] },
    });
  if (f.aiPriority === "none") {
    scoreMatch("$eq", "priorityScore", null);
    filters.scoreRestricted = { $ne: true };
  } else if (f.aiPriority) {
    scoreMatch("$eq", "priorityLevel", priority[f.aiPriority]);
  }
  if (f.signingMin) scoreMatch("$gte", "signingPotentialScore", f.signingMin);
  if (f.contactMin) scoreMatch("$gte", "contactabilityScore", f.contactMin);
  for (const key of ["category", "area", "source", "status"] as const)
    if (f[key]) filters[key] = f[key];
  if (f.batch) filters.batchId = new Types.ObjectId(f.batch);
  if (f.phoneType) filters["axio.phoneType"] = f.phoneType;
  if (f.rating) filters["axio.rating"] = { $gte: f.rating };
  if (f.reviews) filters["axio.reviews"] = { $gte: f.reviews };
  for (const channel of contactFilters)
    if (f[channel]) {
      const match =
        f[channel] === "yes"
          ? { $exists: true, $nin: ["", null] }
          : { $in: ["", null] };
      if (channel === "phone")
        constraints.push({
          [f.phone === "yes" ? "$or" : "$and"]: [
            { "axio.phone": match },
            { "axio.hotline": match },
          ],
        });
      else filters["axio." + channel] = match;
    }
  if (f.q) {
    const escape = (value: string) =>
      value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const normalized = new RegExp(escape(fold(f.q)));
    const original = new RegExp(escape(f.q), "i");
    constraints.push({
      $or: [
        { search: normalized },
        {
          search: { $exists: false },
          $or: [
            { name: original },
            { code: original },
            { area: original },
            { category: original },
          ],
        },
      ],
    });
  }
  constraints.push(filters);
  return { base, query: { $and: constraints }, assessment };
}

export function catalogSort(f: Filters): Record<string, 1 | -1> {
  switch (f.sort) {
    case "district":
      return { "geography.keys.district": 1, _id: 1 };
    case "street":
      return { "geography.keys.street": 1, _id: 1 };
    case "rating":
      return { "axio.rating": -1, _id: 1 };
    case "contactabilityScore":
      return {
        "displayScores.contactabilityScore": -1,
        decisionEvidenceCompleteness: -1,
        _id: 1,
      };
    case "aiScore":
      return { "displayScores.signingPotentialScore": -1, _id: 1 };
    default:
      return {
        scoreRestricted: 1,
        "displayScores.priorityScore": -1,
        "displayScores.signingPotentialScore": -1,
        _id: 1,
      };
  }
}

type AreaGroup = { key: string; label: string; count: number };
export type AreaSummary = {
  district: AreaGroup[];
  ward: AreaGroup[];
  street: AreaGroup[];
  p1: number;
  p2: number;
  unknownDistrict: number;
};
async function areaSummaryFor(
  query: Record<string, unknown>,
): Promise<AreaSummary> {
  const facets = Object.fromEntries(
    ["district", "ward", "street"].map((field) => {
      const key = "geography.keys." + field;
      return [
        field,
        [
          { $match: { [key]: { $type: "string" } } },
          {
            $group: {
              _id: "$" + key,
              label: { $min: "$geography." + field },
              count: { $sum: 1 },
            },
          },
          { $sort: { count: -1, _id: 1 } },
          { $limit: 8 },
          { $project: { _id: 0, key: "$_id", label: 1, count: 1 } },
        ],
      ];
    }),
  );
  const [result] = await models.Merchant.aggregate<{
    district: AreaGroup[];
    ward: AreaGroup[];
    street: AreaGroup[];
    totals: { p1: number; p2: number; unknownDistrict: number }[];
  }>([
    { $match: query },
    {
      $facet: {
        ...facets,
        totals: [
          {
            $group: {
              _id: null,
              p1: {
                $sum: {
                  $cond: [{ $eq: ["$priorityLevel", "P1"] }, 1, 0],
                },
              },
              p2: {
                $sum: {
                  $cond: [{ $eq: ["$priorityLevel", "P2"] }, 1, 0],
                },
              },
              unknownDistrict: {
                $sum: {
                  $cond: [
                    {
                      $eq: [{ $ifNull: ["$geography.keys.district", ""] }, ""],
                    },
                    1,
                    0,
                  ],
                },
              },
            },
          },
        ],
      },
    },
  ]);
  return {
    district: result?.district ?? [],
    ward: result?.ward ?? [],
    street: result?.street ?? [],
    ...(result?.totals[0] ?? { p1: 0, p2: 0, unknownDistrict: 0 }),
  };
}
export async function getCatalog(f: Filters) {
  const { workspaceId } = await pilotContext();
  await refreshScores(workspaceId);
  const { query, base, assessment } = await catalogQuery(f, workspaceId);
  const [
    total,
    categories,
    areas,
    phoneTypes,
    sources,
    batches,
    geography,
    areaSummary,
  ] = await Promise.all([
    models.Merchant.countDocuments(query),
    models.Merchant.distinct("category", base),
    models.Merchant.distinct("area", base),
    models.Merchant.distinct("axio.phoneType", base),
    models.Merchant.distinct("source", base),
    batchesFor(workspaceId),
    geoOptions(workspaceId, f),
    areaSummaryFor(query),
  ]);
  const { pageSize } = f;
  const page = Math.min(f.page, Math.max(1, Math.ceil(total / pageSize)));
  const docs = await models.Merchant.aggregate<RecordData>([
    { $match: query },
    { $set: { displayScores: assessment } },
    { $sort: catalogSort(f) },
    { $skip: (page - 1) * pageSize },
    { $limit: pageSize },
  ]);
  return {
    items: docs.map(docToMerchant),
    total,
    page,
    categories: unique(categories),
    areas: unique(areas),
    phoneTypes: unique(phoneTypes),
    sources: unique(sources),
    batches: batches.filter((b) => b.status === "completed"),
    geography,
    areaSummary,
  };
}
export async function getDashboard() {
  const { workspaceId } = await pilotContext();
  const base = await visibleMerchants(workspaceId);
  const [docs, batches] = await Promise.all([
    models.Merchant.find(base)
      .select(
        "name category axio.phone axio.phoneType axio.zalo axio.website axio.email axio.facebook axio.tiktok axio.address axio.rating axio.reviews duplicateReview",
      )
      .lean<RecordData[]>(),
    batchesFor(workspaceId),
  ]);
  return summarize(docs.map(docToMerchant), batches);
}
export async function getDetail(id: string) {
  if (!/^[a-f0-9]{24}$/.test(id)) return null;
  const { workspaceId } = await pilotContext();
  await refreshScores(workspaceId);
  const base = await visibleMerchants(workspaceId);
  const [doc] = await models.Merchant.aggregate<RecordData>([
    { $match: { ...base, _id: new Types.ObjectId(id) } },
    {
      $set: {
        displayScores: displayScores(await portfolioHybridContext(workspaceId)),
      },
    },
  ]);
  if (!doc) return null;
  const [raw, batch, activity] = await Promise.all([
    doc.batchId
      ? models.RawLead.findOne({
          workspaceId,
          batchId: doc.batchId,
          merchantId: doc._id,
        })
          .select("cells")
          .lean<{ cells: string[] }>()
      : null,
    doc.batchId
      ? models.ImportBatch.findOne({
          _id: doc.batchId,
          workspaceId,
        }).lean<BatchRecord>()
      : null,
    models.Activity.find({ workspaceId, merchantId: doc._id })
      .sort({ occurredAt: -1 })
      .limit(50)
      .lean<Activity[]>(),
  ]);
  return {
    merchant: docToMerchant(doc),
    raw:
      raw && batch?.headers
        ? { headers: batch.headers, cells: raw.cells }
        : undefined,
    batch: batch?.filename,
    activity,
  };
}
type Activity = {
  _id: Types.ObjectId;
  type: string;
  occurredAt: Date;
  note?: string;
};

export async function catalogCandidates(
  workspaceId: Types.ObjectId,
  fingerprints: Candidate["identity"][],
) {
  const base = await visibleMerchants(workspaceId);
  const clauses = Object.keys(identity({})).flatMap((field) => {
    const values = unique(
      fingerprints.map(
        (candidate) => candidate[field as keyof Candidate["identity"]],
      ),
    );
    return values.length ? [{ ["identity." + field]: { $in: values } }] : [];
  });
  if (!clauses.length) return [];
  const docs = await models.Merchant.find({ $and: [base, { $or: clauses }] })
    .select("name identity")
    .lean<RecordData[]>();
  return docs.map((doc) => ({
    id: String(doc._id),
    name: doc.name,
    identity: doc.identity ?? identity({}),
  }));
}
