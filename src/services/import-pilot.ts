import "server-only";
import { createHash } from "node:crypto";
import { Types, type ClientSession } from "mongoose";
import { models } from "@/models";
import { connectMongo } from "@/lib/mongodb";
import {
  analyze,
  fold,
  guessMapping,
  identity,
  type Axio,
  type Identity,
  type Mapping,
  type Sheet,
} from "@/features/import/axio";
import {
  classify,
  reuseTemplate,
  summarizeDecisions,
} from "@/features/import/smart-rules";
import {
  scoringFields,
  scoringCategories,
  scoringInputFields,
  outreachHistory,
} from "@/services/merchant-scoring";
import { searchText } from "@/features/merchants/catalog";
import { parseGeography, type Geography } from "@/features/merchants/geography";

const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const hexId = (value: string) => new Types.ObjectId(hash(value).slice(0, 24));
type Context = { workspaceId: Types.ObjectId };
type MerchantRecord = {
  _id: Types.ObjectId;
  name: string;
  code: string;
  category: string;
  area: string;
  status: string;
  contactEvidence?: import("@/features/merchants/scoring").ScoringInput["contactEvidence"];
  scoringEvidence?: import("@/features/merchants/scoring").ScoringInput["scoringEvidence"];
  verifiedContactChannels?: import("@/features/merchants/scoring").ContactKey[];
  doNotContact?: boolean;
  aiVerifiedNeeds?: string[];
  aiVerifiedObjections?: string[];
  axio?: Axio;
  geography?: Geography;
  verifiedFields?: string[];
  verifiedAt?: Date;
  identity?: Identity;
  batchId?: Types.ObjectId;
};
export async function mappingFor(
  sheet: Sheet,
  source: string,
  workspaceId?: Types.ObjectId,
) {
  const fallback = guessMapping(sheet.headers);
  if (!workspaceId) return fallback;
  const previous = await models.ImportBatch.findOne({
    workspaceId,
    source,
    status: "completed",
  })
    .sort({ createdAt: -1 })
    .select("headers mapping")
    .lean<{ headers?: string[]; mapping?: Mapping }>();
  return previous?.headers && previous.mapping
    ? reuseTemplate(sheet.headers, previous.headers, previous.mapping, fallback)
    : fallback;
}
export async function inspectSheet(
  sheet: Sheet,
  mapping: Mapping,
  { workspaceId }: Pick<Context, "workspaceId">,
  session?: ClientSession,
) {
  const completedQuery = models.ImportBatch.distinct("_id", {
    workspaceId,
    status: "completed",
  });
  if (session) completedQuery.session(session);
  const batches = await completedQuery;
  const query = models.Merchant.find({
    workspaceId,
    $or: [{ batchId: { $exists: false } }, { batchId: { $in: batches } }],
  })
    .select(
      "name code verifiedFields verifiedAt identity " + scoringInputFields,
    )
    .sort({ _id: 1 });
  if (session) query.session(session);
  const docs = await query.lean<MerchantRecord[]>();
  const candidates = docs.map((doc) => ({
    id: String(doc._id),
    name: doc.name,
    identity: { ...identity({ ...doc.axio, name: doc.name }), ...doc.identity },
  }));
  const merchants = new Map(
    docs.map((doc) => [String(doc._id), { ...doc, id: String(doc._id) }]),
  );
  const rows = analyze(sheet, mapping, candidates).map((row) => {
    const decision = classify(row, merchants);
    const target = decision.target && merchants.get(decision.target);
    if (decision.kind === "update" && target)
      target.axio = { ...target.axio, ...decision.patch };
    return { ...row, decision };
  });
  return { rows, merchants };
}
export async function saveImport(
  sheet: Sheet,
  mapping: Mapping,
  filename: string,
  source: string,
  requested: number[],
  context: Context,
) {
  const { workspaceId } = context;
  const fingerprint = hash(
    JSON.stringify([sheet.headers, sheet.rows.map((row) => row.cells)]),
  );
  const batchId = hexId(String(workspaceId) + ":" + fingerprint);
  const mongo = await connectMongo();
  return mongo.connection.transaction(async (session) => {
    // This workspace write serializes imports across different app processes.
    const workspace = await models.Workspace.updateOne(
      { _id: workspaceId },
      { $inc: { importRevision: 1 } },
      { session, timestamps: false },
    );
    if (workspace.matchedCount !== 1)
      throw new Error("Workspace không còn tồn tại.");
    const existing = await models.ImportBatch.findOne({
      _id: batchId,
      workspaceId,
    }).session(session);
    if (existing?.status === "completed")
      return {
        imported: Number(existing.stats?.imported ?? 0),
        updated: Number(existing.stats?.updated ?? 0),
        existing: true,
      };
    if (existing)
      throw new Error(
        "Lượt nhập cũ chưa hoàn tất. Cần quản lý rà soát trước khi thử lại.",
      );
    const { rows, merchants } = await inspectSheet(
      sheet,
      mapping,
      context,
      session,
    );
    const keep = new Set(requested);
    const stats = summarizeDecisions(
      rows.map((row) => row.decision),
      keep,
      rows.map((row) => row.number),
    );
    await models.ImportBatch.create(
      [
        {
          _id: batchId,
          workspaceId,
          contributor: "Nhập tại máy cục bộ",
          source,
          filename,
          sheet: sheet.name,
          headers: sheet.headers,
          mapping,
          status: "completed",
          rowCount: rows.length,
          fingerprint,
          stats,
          decisions: [...keep],
        },
      ],
      { session },
    );
    const now = new Date();
    const categories = await scoringCategories(workspaceId, session);
    const updates = new Set<string>();
    for (let start = 0; start < rows.length; start += 500) {
      const merchantWrites = [];
      const rawWrites = [];
      for (const row of rows.slice(start, start + 500)) {
        const { decision } = row;
        const create =
          decision.kind === "new" ||
          decision.kind === "warning" ||
          (decision.kind === "possible" && keep.has(row.number));
        const name = row.data.name ?? "";
        const target = decision.target;
        const merchantId = create
          ? hexId(String(batchId) + ":" + row.number)
          : target?.startsWith("row-")
            ? undefined
            : target
              ? new Types.ObjectId(target)
              : undefined;
        if (create) {
          const code = "AX-" + String(merchantId);
          const category = row.data.category ?? "Chưa phân loại";
          const area = deriveArea(row.data.address);
          const axio = row.data;
          const geography = parseGeography(
            mapping.address === undefined
              ? axio.address
              : row.cells[mapping.address] || axio.address,
            axio.latitude,
            axio.longitude,
          );
          merchantWrites.push({
            insertOne: {
              document: {
                _id: merchantId,
                workspaceId,
                code,
                name,
                category,
                area,
                axio,
                geography,
                status: "new",
                ...scoringFields(
                  { name, category, area, axio, geography, status: "new" },
                  categories,
                ),
                source,
                batchId,
                sourceRow: row.number,
                duplicateReview: decision.kind === "possible",
                importWarnings: decision.warnings,
                search: searchText({ name, code, category, area, axio }),
                identity: identity(axio),
              },
            },
          });
        }
        if (target && decision.kind === "update") updates.add(target);
        rawWrites.push({
          insertOne: {
            document: {
              workspaceId,
              batchId,
              rowNumber: row.number,
              name: name || "(thiếu tên)",
              status:
                create || decision.kind === "update" ? "accepted" : "rejected",
              cells: row.cells,
              issues: decision.warnings,
              matches: row.matches,
              merchantId,
              createdAt: now,
              updatedAt: now,
            },
          },
        });
      }
      if (merchantWrites.length)
        await models.Merchant.bulkWrite(merchantWrites, { session });
      await models.RawLead.bulkWrite(rawWrites, { session });
    }
    const patches = new Map<string, Axio>();
    const originalAddresses = new Map<string, string>();
    for (const row of rows)
      if (row.decision.kind === "update" && row.decision.target) {
        patches.set(row.decision.target, {
          ...patches.get(row.decision.target),
          ...row.decision.patch,
        });
        if (row.decision.patch.address && mapping.address !== undefined)
          originalAddresses.set(
            row.decision.target,
            row.cells[mapping.address] || row.decision.patch.address,
          );
      }
    const history = updates.size
      ? await outreachHistory(workspaceId, session)
      : new Map();
    const changed = [...updates].map((target) => {
      const doc = merchants.get(target)!;
      const fields = Object.fromEntries(
        Object.entries(patches.get(target) ?? {}).map(([field, value]) => [
          "axio." + field,
          value,
        ]),
      );
      const geography = doc.geography?.manual
        ? doc.geography
        : parseGeography(
            doc.geography?.originalAddress ??
              doc.geography?.fullAddress ??
              originalAddresses.get(target) ??
              doc.axio?.address,
            doc.axio?.latitude,
            doc.axio?.longitude,
          );
      return {
        updateOne: {
          filter: { workspaceId, _id: doc._id },
          update: {
            $set: {
              ...fields,
              ...scoringFields(
                { ...doc, geography, outreach: history.get(target) },
                categories,
              ),
              search: searchText(doc),
              identity: identity({ ...doc.axio, name: doc.name }),
              ...(!doc.geography?.manual && { geography }),
            },
          },
        },
      };
    });
    for (let start = 0; start < changed.length; start += 500)
      await models.Merchant.bulkWrite(changed.slice(start, start + 500), {
        session,
      });
    await models.AuditLog.create(
      [
        {
          workspaceId,
          action: "import.completed",
          entityType: "import_batch",
          entityId: batchId,
          occurredAt: new Date(),
        },
      ],
      { session },
    );
    return {
      imported: stats.imported,
      updated: stats.updated,
      existing: false,
    };
  });
}
function deriveArea(address?: string) {
  const regions = address
    ?.split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const last = regions?.at(-1);
  return (
    (last && fold(last) === "viet nam" ? regions?.at(-2) : last) ??
    "Chưa xác định"
  ).slice(0, 80);
}
