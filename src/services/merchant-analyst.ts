import "server-only";
import { createHash } from "node:crypto";
import { Types } from "mongoose";
import { connectMongo } from "@/lib/mongodb";
import {
  aiConfig,
  aiModel,
  providerKey,
  preferencesFor,
  completionBudget,
  rateKey,
  groqModels,
  type AiPreferences,
  type GroqModel,
} from "@/config/ai";
import {
  analystKnowledgeModel,
  analystRunModel,
  models,
  playbookModel,
} from "@/models";
import { pilotContext } from "@/services/local-pilot";
import {
  contactNames,
  scoreRestricted,
  scoringVersion,
  contactScores,
  decisionProfileFor,
  type ScoringInput,
} from "@/features/merchants/scoring";
import {
  compactHybridContext,
  portfolioHybridContext,
  scoringFields,
  outreachHistory,
  scoringInputFields,
} from "@/services/merchant-scoring";
import { platformConfigFor } from "@/services/platform-context";
import { visibleMerchants } from "@/services/pilot-catalog";
import {
  knowledgeSchema,
  pii,
  promptVersion,
  guardRecommendation,
  output,
  signalsFor,
  validateResult,
  type Knowledge,
  type Result,
} from "@/features/ai-pilot/analyst";
import {
  providerError,
  requestBriefs,
  tokenEstimate,
  InvalidProviderResult,
  readGroqLimits,
} from "@/lib/analyst-provider";
import {
  groqFreeLimits,
  groqWait,
  snapshotRate,
  type GroqRate,
} from "@/features/ai-pilot/groq-rate";

import {
  hybridAssessment,
  type Assessment,
} from "@/features/merchants/hybrid-scoring";

import { approvedContext } from "@/features/ai-pilot/compact-context";
import { pilotPlaybooks, playbookSize, selectPlaybook, type Playbook } from "@/features/ai-pilot/playbook";

type AnalysisResponse =
  | {
      status: 200;
      result: ReturnType<typeof toView>;
      cached: boolean;
      limits?: ReturnType<typeof readGroqLimits>;
      usage?: {
        inputTokens: number;
        outputTokens: number;
        reasoningTokens?: number;
        latencyMs?: number;
      };
    }
  | {
      status: number;
      error: string;
      retryAfter?: number;
      playbookAvailable?: boolean;
    };

type SavedHybrid = {
  assessment: Assessment;
  preliminary: Assessment;
  context: string;
  fingerprint: string;
};

const viewFields =
  "analysisResult hybrid scoringVersion legacyScoring createdAt completedAt model knowledgeVersion inputTokens outputTokens";
type View = {
  analysisResult: Result;
  hybrid?: SavedHybrid;
  scoringVersion?: string;
  legacyScoring?: boolean;
  createdAt: Date;
  completedAt?: Date;
  model: string;
  knowledgeVersion: string;
  inputTokens?: number;
  outputTokens?: number;
};
function contactContext(merchant: ScoringInput) {
  return {
    restricted: scoreRestricted(merchant),
    available: contactScores(merchant)
      .filter(({ status }) => status === "verified" || status === "recorded")
      .map(({ key }) => contactNames[key]),
  };
}
const toView = (
  doc: View,
  context: ReturnType<typeof contactContext>,
  active = true,
) => ({
  analysisResult: guardRecommendation(
    output.parse(doc.analysisResult),
    context,
  ),
  hybrid: context.restricted
    ? undefined
    : doc.hybrid && {
        assessment: doc.hybrid.assessment,
        preliminary: doc.hybrid.preliminary,
      },
  hybridCurrent: active,
  analysisScoringVersion: doc.scoringVersion ?? "legacy",
  legacyScoring:
    doc.legacyScoring === true ||
    doc.scoringVersion !== scoringVersion ||
    !doc.hybrid,
  model: doc.model,
  knowledgeVersion: doc.knowledgeVersion,
  createdAt: (doc.completedAt ?? doc.createdAt).toISOString(),
});
const currentKnowledge = async (workspaceId: Types.ObjectId) => {
  const doc = await analystKnowledgeModel
    .findOne({ workspaceId })
    .select("version content")
    .lean<{ version: number; content: unknown }>();
  return {
    version: doc?.version ?? 0,
    content: knowledgeSchema.parse(doc?.content ?? {}),
  };
};
const boundaries = (now: Date) => {
  const offset = 7 * 60 * 60 * 1000;
  const shifted = new Date(now.getTime() + offset);
  const start = (day: number) =>
    new Date(
      Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), day) - offset,
    );
  return { day: start(shifted.getUTCDate()), month: start(1) };
};
type Counts = {
  calls: number;
  today: number;
  cached: number;
  failed: number;
  completed: number;
  playbook: number;
  modelFallbacks: number;
  input: number;
  output: number;
  reasoning: number;
  reasoningCalls: number;
  providerCached: number;
  completedTokens: number;
  saved: number;
  todayTokens: number;
  estimatedToday: number;
};
const persistedTokens = {
  $add: [{ $ifNull: ["$inputTokens", 0] }, { $ifNull: ["$outputTokens", 0] }],
};
const reservedOrUsed = {
  $max: [{ $ifNull: ["$reservedTokens", 0] }, persistedTokens],
};
const madeCall = {
  $gt: [
    {
      $ifNull: [
        "$apiRequests",
        { $cond: [{ $in: ["$status", ["completed", "failed"]] }, 1, 0] },
      ],
    },
    0,
  ],
};
const emptyCounts: Counts = {
  calls: 0,
  today: 0,
  cached: 0,
  failed: 0,
  completed: 0,
  playbook: 0,
  modelFallbacks:0,
  input: 0,
  output: 0,
  reasoning: 0,
  reasoningCalls: 0,
  providerCached: 0,
  completedTokens: 0,
  saved: 0,
  todayTokens: 0,
  estimatedToday: 0,
};

async function totals(workspaceId: Types.ObjectId, day: Date, month: Date) {
  const count = (check: unknown) => ({ $sum: { $cond: [check, 1, 0] } });
  const isToday = { $gte: ["$createdAt", day] };
  const [row] = await analystRunModel.aggregate<Counts>([
    { $match: { workspaceId, createdAt: { $gte: month } } },
    {
      $group: {
        _id: null,
        calls: count(madeCall),
        today: count({ $and: [madeCall, isToday] }),
        cached: count({ $eq: ["$status", "cache"] }),
        completed: count({ $eq: ["$status", "completed"] }),
        failed: count({ $and: [madeCall, { $eq: ["$status", "failed"] }] }),
        playbook: count({ $eq: ["$status", "playbook"] }),
        modelFallbacks:count({$and:[madeCall,{$eq:["$modelFallback",true]}]}),
        input: { $sum: "$inputTokens" },
        output: { $sum: "$outputTokens" },
        reasoning: { $sum: "$reasoningTokens" },
        reasoningCalls: count({ $isNumber: "$reasoningTokens" }),
        providerCached: { $sum: "$providerCachedTokens" },
        completedTokens: {
          $sum: {
            $cond: [{ $eq: ["$status", "completed"] }, persistedTokens, 0],
          },
        },
        saved: {
          $sum: {
            $add: [
              { $ifNull: ["$savedInputTokens", 0] },
              { $ifNull: ["$savedOutputTokens", 0] },
            ],
          },
        },
        todayTokens: { $sum: { $cond: [isToday, persistedTokens, 0] } },
        estimatedToday: { $sum: { $cond: [isToday, reservedOrUsed, 0] } },
      },
    },
  ]);
  return row ?? emptyCounts;
}

type WorkspaceAi = {
  aiPreferences?: unknown;
  aiGroqRate?: GroqRate;
  aiGroqRates?: Record<string, GroqRate>;
};
const workspaceAi = (workspaceId: Types.ObjectId) =>
  models.Workspace.findById(workspaceId)
    .select("aiPreferences aiGroqRate aiGroqRates")
    .lean<WorkspaceAi>();
const rateFor = (workspace: WorkspaceAi | null, model: GroqModel) =>
  workspace?.aiGroqRates?.[rateKey(model)] ??
  (model === groqModels[1] ? workspace?.aiGroqRate : undefined);

export async function analystSettings() {
  const { workspaceId } = await pilotContext();
  const { day, month } = boundaries(new Date());
  const [knowledge, usage, workspace] = await Promise.all([
    currentKnowledge(workspaceId),
    totals(workspaceId, day, month),
    workspaceAi(workspaceId),
  ]);
  const cfg = aiConfig(),
    preferences = preferencesFor(workspace?.aiPreferences, cfg),
    model = aiModel(cfg, preferences.mode);
  return {
    knowledge,
    usage,
    preferences,
    enabled: cfg.AI_ENABLED === "true" && Boolean(providerKey()),
    model,
    provider: cfg.AI_PROVIDER,
    limits: groqFreeLimits,
    lastRate: rateFor(workspace, model),
    fallbackModel: cfg.GROQ_FALLBACK_MODEL,
    resetAt: new Date(day.getTime() + 86400000).toISOString(),
  };
}
export async function saveAiPreferences(preferences: AiPreferences) {
  const { workspaceId } = await pilotContext();
  const result = await models.Workspace.updateOne(
    { _id: workspaceId },
    { $set: { aiPreferences: preferences } },
    { timestamps: false },
  );
  return result.matchedCount === 1;
}

export async function usePlaybook(id: string) {
  const { workspaceId } = await pilotContext();
  const merchant = await models.Merchant.findOne({
    ...(await visibleMerchants(workspaceId)),
    _id: id,
  })
    .select(scoringInputFields)
    .lean<ScoringInput>();
  if (!merchant)
    return { status: 404, error: "Không tìm thấy Merchant." } as const;
  const evidence = {
    ...merchant,
    outreach: (await outreachHistory(workspaceId)).get(id),
  };
  if (scoreRestricted(evidence))
    return { status: 422, error: "Hồ sơ đang hạn chế tiếp cận." } as const;
  const category = signalsFor(merchant).category;
  const profile = decisionProfileFor(evidence);
  const documents = await playbookModel
    .find({ workspaceId })
    .select("-_id -workspaceId")
    .lean<Playbook[]>();
  const library = Array.from(
    new Map(
      [...pilotPlaybooks, ...documents].map((value) => [value.slug, value]),
    ).values(),
  );
  const value = selectPlaybook(library,category,profile);
  if (!value)
    return { status: 503, error: "Chưa có playbook phù hợp." } as const;
  const template: Playbook = {
    ...value,
    channel: contactContext(evidence).available.length
      ? value.channel
      : "Xác minh kênh công khai của cửa hàng trước khi tiếp cận.",
  };
  if (documents.length < pilotPlaybooks.length) {
    await playbookModel.createIndexes();
    await playbookModel
      .bulkWrite(
        pilotPlaybooks.map((entry) => ({
          updateOne: {
            filter: { workspaceId, slug: entry.slug },
            update: { $setOnInsert: { ...entry, workspaceId } },
            upsert: true,
          },
        })),
        { ordered: false },
      )
      .catch((error: unknown) => {
        if ((error as { code?: number }).code !== 11000) throw error;
      });
  }
  await analystRunModel.create({
    workspaceId,
    merchantId: new Types.ObjectId(id),
    provider: "groq",
    model: "playbook",
    merchantDataHash: createHash("sha256").update(value.slug).digest("hex"),
    promptVersion: "playbook-v1",
    knowledgeVersion: "0",
    status: "playbook",
    apiRequests: 0,
    estimatedCostUsd: 0,
  });
  return { status: 200, template } as const;
}

export async function saveAnalystKnowledge(
  expected: number,
  content: Knowledge,
) {
  if (
    Object.values(content.notes).some(
      (note) => note.share && note.verified && pii.test(note.text),
    )
  )
    return 422;
  const { workspaceId } = await pilotContext();
  const conn = await connectMongo();
  return conn.connection.transaction(async (session) => {
    await models.Workspace.updateOne(
      { _id: workspaceId },
      { $inc: { aiRevision: 1 } },
      { session, timestamps: false },
    );
    const existing = await analystKnowledgeModel
      .findOne({ workspaceId })
      .session(session);
    if ((existing?.version ?? 0) !== expected) return 409;
    await analystKnowledgeModel.updateOne(
      { workspaceId },
      { $set: { version: expected + 1, content } },
      { session, upsert: true, runValidators: true },
    );
    return 200;
  });
}
export async function latestAnalysis(merchantId: string) {
  const { workspaceId } = await pilotContext();
  const merchant = await models.Merchant.findOne({
    ...(await visibleMerchants(workspaceId)),
    _id: merchantId,
  })
    .select(scoringInputFields + " scoringFingerprint updatedAt")
    .lean<ScoringInput & { scoringFingerprint?: string; updatedAt?: Date }>();
  if (!merchant) return { allowed: false, enabled: false, result: null };
  const currentContext = await portfolioHybridContext(workspaceId);
  const completed = { workspaceId, merchantId, status: "completed" };
  const findRun = (filter: object) =>
    analystRunModel
      .findOne(filter)
      .sort({ createdAt: -1, _id: -1 })
      .select(viewFields + " -_id")
      .lean<View>();
  const doc =
    (merchant.scoringFingerprint && currentContext.length
      ? await findRun({
          ...completed,
          "hybrid.fingerprint": merchant.scoringFingerprint,
          "hybrid.context": { $in: currentContext },
        })
      : null) ?? (await findRun(completed));
  let enabled = true;
  try {
    enabled = aiConfig().AI_ENABLED === "true";
  } catch {
    // Keep saved results readable. A new request reports the configuration error.
  }
  return {
    allowed: true,
    enabled,
    result: doc
      ? toView(
          doc,
          contactContext({
            ...merchant,
            outreach: (await outreachHistory(workspaceId)).get(merchantId),
          }),
          doc.hybrid?.fingerprint === merchant.scoringFingerprint &&
            currentContext.includes(doc.hybrid?.context ?? ""),
        )
      : null,
  };
}

export async function analyzeMerchant(
  id: string,
  force = false,
  fallback?: GroqModel,
): Promise<AnalysisResponse> {
  const { workspaceId } = await pilotContext();
  let cfg;
  try {
    cfg = aiConfig();
  } catch {
    return {
      status: 503,
      error:
        "Cấu hình AI không hợp lệ. Kiểm tra nhà cung cấp, model và giới hạn token.",
    };
  }
  if (cfg.AI_ENABLED !== "true")
    return { status: 503, error: "AI đang tắt trong cấu hình." };
  const merchant = await models.Merchant.findOne({
    ...(await visibleMerchants(workspaceId)),
    _id: id,
  })
    .select(scoringInputFields + " scoringFingerprint updatedAt")
    .lean<ScoringInput & { scoringFingerprint?: string; updatedAt?: Date }>();
  if (!merchant)
    return { status: 404, error: "Không tìm thấy Merchant trong workspace." };
  const [knowledge, platform, history, workspace] = await Promise.all([
    currentKnowledge(workspaceId),
    platformConfigFor(workspaceId),
    outreachHistory(workspaceId),
    workspaceAi(workspaceId),
  ]);
  const evidence = { ...merchant, outreach: history.get(id) };
  const contact = contactContext(evidence);
  if (contact.restricted)
    return { status: 422, error: "Hồ sơ đang hạn chế tiếp cận." };
  const signals = { ...signalsFor(merchant), ...contact };
  const score = scoringFields(evidence, knowledge.content.approvedCategories);
  const preferences = preferencesFor(workspace?.aiPreferences, cfg);
  const model = fallback ?? aiModel(cfg, preferences.mode);
  const context = compactHybridContext(
    knowledge.content,
    platform.content,
    cfg,
  );
  const profile = decisionProfileFor(evidence);
  const round = (value: number | null) =>
    value === null ? null : Math.round(value);
  const verified = score.scoreFactors
    .filter(
      ({ key, state }) =>
        !["rating", "reviews", "industry"].includes(key) && state !== "unknown",
    )
    .map(({ key, state }) => key + ":" + state);
  const item = {
    id: "m1",
    nganh: signals.category,
    sao: signals.rating,
    review: signals.reviews,
    loai:
      profile.businessModel === "unknown"
        ? signals.structureSignal
        : profile.businessModel,
    quyMo: playbookSize(profile.verifiedLocations),
    kenh: signals.available,
    so: signals.phoneType,
    web: signals.websiteRecorded || undefined,
    marketing: [...signals.technologies, ...signals.adSignals].slice(0, 3),
    quyen: profile.authority,
    dauMoi: profile.role,
    trucTiep: profile.direct,
    cap: profile.scope,
    xacMinh: verified,
    nhuCau: signals.verifiedNeeds,
    raoCan: signals.verifiedObjections,
    soBo: [
      round(score.preliminaryScores.businessFitScore),
      round(score.preliminaryScores.contactabilityScore),
      round(score.preliminaryScores.signingPotentialScore),
    ],
  };
  const payload = {
    facts: approvedContext(
      knowledge.content,
      platform.content,
      signals.category,
      preferences.mode === "deep",
    ),
    items: [item],
  };
  const knowledgeVersion = String(knowledge.version);
  const hash = createHash("sha256")
    .update(
      JSON.stringify([
        item,
        payload.facts,
        scoringVersion,
        promptVersion,
        model,
        preferences.mode,
      ]),
    )
    .digest("hex");
  const merchantId = new Types.ObjectId(id);
  const entry = {
    workspaceId,
    merchantId,
    provider: cfg.AI_PROVIDER,
    model,
    merchantDataHash: hash,
    promptVersion,
    scoringVersion,
    knowledgeVersion,
    platformVersion: String(platform.version),
  };
  const conn = await connectMongo();
  const saveMerchantAssessment = async (
    hybrid: SavedHybrid,
    when: Date,
    session: import("mongoose").ClientSession,
  ) => {
    const updated = await models.Merchant.updateOne(
      {
        _id: merchantId,
        workspaceId,
        updatedAt: merchant.updatedAt ?? { $exists: false },
        scoringFingerprint: merchant.scoringFingerprint ?? { $exists: false },
      },
      {
        $set: {
          aiAt: when,
          ...score,
          hybridScores: {
            context,
            fingerprint: hybrid.fingerprint,
            assessment: hybrid.assessment,
          },
        },
      },
      { session, timestamps: false },
    );
    return updated.matchedCount === 1;
  };
  const reservedTokens = tokenEstimate(
    payload,
    completionBudget(cfg, preferences.mode),
    preferences.mode,
  ).reserved;
  const ratePath = "aiGroqRates." + rateKey(model);
  const reserved = await conn.connection.transaction(async (session) => {
    const ws = await models.Workspace.updateOne(
      { _id: workspaceId },
      { $inc: { aiRevision: 1 } },
      { session, timestamps: false },
    );
    if (ws.matchedCount !== 1)
      return { status: 403 as const, error: "Workspace không khả dụng." };
    const now = new Date();
    if (!force) {
      const hit = await analystRunModel
        .findOne({
          workspaceId,
          merchantId,
          merchantDataHash: hash,
          status: "completed",
        })
        .sort({ createdAt: -1, _id: -1 })
        .select(viewFields + " -_id")
        .session(session)
        .lean<View>();
      if (hit?.hybrid) {
        if (
          !(await saveMerchantAssessment(
            { ...hit.hybrid, fingerprint: score.scoringFingerprint, context },
            hit.completedAt ?? hit.createdAt,
            session,
          ))
        )
          return {
            status: 409 as const,
            error: "Hồ sơ vừa thay đổi. Hãy tải lại trước khi phân tích.",
          };
        await analystRunModel.create(
          [
            {
              ...entry,
              status: "cache",
              apiRequests: 0,
              estimatedCostUsd: 0,
              savedInputTokens: hit.inputTokens,
              savedOutputTokens: hit.outputTokens,
            },
          ],
          { session },
        );
        return {
          status: 200 as const,
          result: toView(hit, contact),
          cached: true,
        };
      }
    }
    if (!providerKey())
      return { status: 503 as const, error: "Chưa cấu hình Groq API Key." };
    if (
      await analystRunModel
        .exists({
          workspaceId,
          status: "pending",
          leaseUntil: { $gt: now },
        })
        .session(session)
    )
      return {
        status: 409 as const,
        error:
          "Workspace đang có một lượt phân tích. Hãy chờ lượt đó hoàn tất.",
      };
    {
      const workspace = await models.Workspace.findById(workspaceId)
        .select("aiGroqRate aiGroqRates")
        .session(session)
        .lean<WorkspaceAi>();
      const rate = rateFor(workspace, model);
      const retryAfter = groqWait(rate, reservedTokens, now.getTime());
      if (retryAfter)
        return {
          status: 429 as const,
          retryAfter,
          error: "Groq chưa khôi phục hạn mức. Vui lòng thử lại sau.",
        };
      const tpm = Math.min(
        rate?.tokensLimit ?? groqFreeLimits.tpm,
        groqFreeLimits.tpm,
      );
      const rpd = Math.min(
        rate?.requestsLimit ?? groqFreeLimits.rpd,
        groqFreeLimits.rpd,
      );
      const minute = new Date(now.getTime() - 60000);
      const dayStart = new Date(now.getTime() - 86400000);
      const units = {
        $max: [
          { $ifNull: ["$reservedTokens", 0] },
          {
            $subtract: [
              persistedTokens,
              { $ifNull: ["$providerCachedTokens", 0] },
            ],
          },
        ],
      };
      const [used] = await analystRunModel
        .aggregate<{
          count: number;
          minuteCount: number;
          dayTokens: number;
          minuteTokens: number;
        }>([
          {
            $match: {
              workspaceId,
              provider: "groq",
              model,
              status: { $in: ["pending", "completed", "failed"] },
              createdAt: { $gte: dayStart },
            },
          },
          {
            $group: {
              _id: null,
              count: { $sum: 1 },
              minuteCount: {
                $sum: { $cond: [{ $gte: ["$createdAt", minute] }, 1, 0] },
              },
              dayTokens: { $sum: units },
              minuteTokens: {
                $sum: { $cond: [{ $gte: ["$createdAt", minute] }, units, 0] },
              },
            },
          },
        ])
        .session(session);
      if (reservedTokens > tpm)
        return {
          status: 422 as const,
          error:
            "Nội dung phân tích vượt hạn mức token mỗi phút của Groq Free. Rút ngắn kiến thức được chia sẻ.",
        };
      if (
        (used?.count ?? 0) >= rpd ||
        (used?.dayTokens ?? 0) + reservedTokens > groqFreeLimits.tpd
      )
        return {
          status: 429 as const,
          error: "Đã đạt hạn mức ngày của Groq Free.",
        };
      if (
        (used?.minuteCount ?? 0) >= groqFreeLimits.rpm ||
        (used?.minuteTokens ?? 0) + reservedTokens > tpm
      )
        return {
          status: 429 as const,
          retryAfter: 60,
          error: "Đã đạt hạn mức mỗi phút của Groq Free.",
        };
    }
    const { day, month } = boundaries(now);
    const [budget] = await analystRunModel
      .aggregate<{ day: number; month: number }>([
        {
          $match: {
            workspaceId,
            createdAt: { $gte: month },
            status: { $in: ["pending", "completed", "failed"] },
          },
        },
        {
          $group: {
            _id: null,
            month: { $sum: reservedOrUsed },
            day: {
              $sum: {
                $cond: [{ $gte: ["$createdAt", day] }, reservedOrUsed, 0],
              },
            },
          },
        },
      ])
      .session(session);
    if (
      (budget?.day ?? 0) + reservedTokens > preferences.dailyTokenBudget ||
      (budget?.month ?? 0) + reservedTokens > preferences.monthlyTokenBudget
    )
      return {
        status: 429 as const,
        error: "Đã đạt ngân sách token an toàn. Có thể dùng Smart BD Playbook.",
      };
    const [run] = await analystRunModel.create(
      [
        {
          ...entry,
          status: "pending",
          ...(fallback && { modelFallback:true }),
          apiRequests: 0,
          reservedTokens,
          estimatedCostUsd: 0,
          leaseUntil: new Date(now.getTime() + cfg.AI_TIMEOUT_MS + 30000),
        },
      ],
      { session },
    );
    return { status: 201 as const, runId: run._id };
  });
  if (reserved.status !== 201)
    return "error" in reserved
      ? { ...reserved, playbookAvailable: reserved.status === 429 }
      : reserved;
  const filter = {
    _id: reserved.runId,
    workspaceId,
    merchantId,
    status: "pending",
  };
  const started = Date.now();
  let response, analysisResult, hybrid: SavedHybrid;
  let latencyMs;
  try {
    await analystRunModel.updateOne(filter, { $set: { apiRequests: 1 } });
    response = await requestBriefs(payload, {
      cfg,
      mode: preferences.mode,
      model,
    });
    latencyMs = Date.now() - started;
    analysisResult = validateResult(response.items[0].parsed, signals);
    if (!analysisResult.contextualScores)
      throw new Error("Missing contextual scores");
    const contextual = analysisResult.contextualScores;
    const industry =
      signals.category !== "Khác" || profile.businessModel !== "unknown";
    const reachable =
      signals.available.length > 0 ||
      profile.direct === "yes" ||
      profile.booked;
    const commercial =
      industry &&
      (reachable ||
        signals.websiteRecorded ||
        signals.rating !== null ||
        signals.reviews !== null ||
        signals.verifiedNeeds.length > 0 ||
        profile.businessModel !== "unknown");
    analysisResult.contextualScores = {
      businessFitScore: industry ? contextual.businessFitScore : null,
      contactabilityScore: reachable ? contextual.contactabilityScore : null,
      contactabilityRange: reachable ? contextual.contactabilityRange : null,
      signingPotentialScore: commercial
        ? contextual.signingPotentialScore
        : null,
      signingPotentialRange: commercial
        ? contextual.signingPotentialRange
        : null,
    };
    const confidence =
      (analysisResult.supportingEvidence?.length ?? 0) < 2
        ? "Thấp"
        : analysisResult.confidenceLevel === "Cao" &&
            (score.contactReadiness.decisionMaker !== "verified" ||
              score.dataCompleteness < 50)
          ? "Trung bình"
          : analysisResult.confidenceLevel;
    hybrid = {
      assessment: hybridAssessment(
        score.preliminaryScores,
        analysisResult.contextualScores,
        confidence,
        cfg.AI_HYBRID_RULE_WEIGHT,
        score,
      ),
      preliminary: score.preliminaryScores,
      context,
      fingerprint: score.scoringFingerprint,
    };
  } catch (error) {
    const failure = providerError(error);
    const invalid = error instanceof InvalidProviderResult ? error : undefined;
    const measured = response ?? invalid?.usage;
    const observedLimits = response?.limits ?? invalid?.limits;
    try {
      if (failure.status === 429 || observedLimits) {
        const headers =
          observedLimits ??
          readGroqLimits((error as { headers?: Headers } | undefined)?.headers);
        const now = Date.now();
        const pause =
          failure.status === 429
            ? now +
              (failure.retryAfter ??
                (headers.requestsRemaining === 0 ||
                headers.tokensRemaining === 0
                  ? 0
                  : 60)) *
                1000
            : undefined;
        await models.Workspace.updateOne(
          { _id: workspaceId },
          {
            $set: {
              [ratePath]: { ...snapshotRate(headers, now), pauseUntil: pause },
            },
          },
          { timestamps: false },
        );
      }
      await analystRunModel.updateOne(filter, {
        $set: {
          status: "failed",
          failureKind: invalid ? "validation:" + invalid.reason : response ? "validation" : "provider",
          ...(measured && {
            inputTokens: measured.inputTokens,
            outputTokens: measured.outputTokens,
            reasoningTokens: measured.reasoningTokens,
            providerCachedTokens: measured.providerCachedTokens,
            reservedTokens: 0,
          }),
        },
        $unset: { leaseUntil: 1 },
      });
    } catch {
      return {
        status: 503,
        error: "MongoDB không lưu được trạng thái lượt phân tích.",
      };
    }
    const missingModel =
      (error as { status?: number; code?: string }).status === 404 ||
      ["model_not_found","model_decommissioned"].includes((error as {code?:string}).code ?? "");
    if (
      !fallback &&
      missingModel &&
      cfg.GROQ_FALLBACK_MODEL &&
      cfg.GROQ_FALLBACK_MODEL !== model
    )
      return analyzeMerchant(id, force, cfg.GROQ_FALLBACK_MODEL);
    return { ...failure, playbookAvailable: failure.status === 429 };
  }
  try {
    const createdAt = new Date();
    const saved = {
      analysisResult,
      hybrid,
      scoringVersion,
      legacyScoring: false,
      model: aiModel(cfg),
      knowledgeVersion,
      completedAt: createdAt,
    };
    await conn.connection.transaction(async (session) => {
      const updated = await analystRunModel.updateOne(
        filter,
        {
          $set: {
            ...saved,
            status: "completed",
            confidenceLevel: analysisResult.confidenceLevel,
            inputTokens: response.inputTokens,
            outputTokens: response.outputTokens,
            reasoningTokens: response.reasoningTokens,
            providerCachedTokens: response.providerCachedTokens,
            latencyMs,
            reservedTokens: 0,
            estimatedCostUsd: 0,
          },
          $unset: { leaseUntil: 1 },
        },
        { session },
      );
      if (updated.matchedCount !== 1) throw new Error("Reservation missing");
      if (response.limits)
        await models.Workspace.updateOne(
          { _id: workspaceId },
          { $set: { [ratePath]: snapshotRate(response.limits) } },
          { session, timestamps: false },
        );
      if (!(await saveMerchantAssessment(hybrid, createdAt, session)))
        throw new Error("Merchant changed during analysis");
    });
    return {
      status: 200,
      result: toView({ ...saved, createdAt }, contact),
      cached: false,
      limits: response.limits,
      usage: {
        inputTokens: response.inputTokens,
        outputTokens: response.outputTokens,
        reasoningTokens: response.reasoningTokens,
        latencyMs,
      },
    };
  } catch {
    await analystRunModel
      .updateOne(filter, {
        $set: {
          status: "failed",
          failureKind: "persistence",
          inputTokens: response?.inputTokens,
          outputTokens: response?.outputTokens,
          reasoningTokens: response?.reasoningTokens,
          providerCachedTokens: response?.providerCachedTokens,
          reservedTokens: 0,
        },
        $unset: { leaseUntil: 1 },
      })
      .catch(() => {});
    return {
      status: 503,
      error: "AI đã trả kết quả nhưng MongoDB không lưu được phân tích.",
    };
  }
}
