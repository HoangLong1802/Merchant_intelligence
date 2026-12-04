import mongoose, { Schema, type SchemaDefinition } from "mongoose";

const string = (maxlength = 160) => ({
  type: String,
  required: true,
  trim: true,
  maxlength,
});
const ref = (model: string) => ({
  type: Schema.Types.ObjectId,
  required: true,
  ref: model,
});
const choice = (...values: string[]) => ({
  type: String,
  enum: values,
  required: true,
});
const date = { type: Date, required: true };
const count = {
  type: Number,
  required: true,
  min: 0,
  validate: Number.isSafeInteger,
};
const positiveCount = { ...count, min: 1 };
const workspaceId = ref("Workspace");
const optionalText = { type: String, maxlength: 4000 };
const axioData = new Schema(
  {
    ordinal: optionalText,
    name: optionalText,
    category: optionalText,
    address: optionalText,
    phone: optionalText,
    phoneType: optionalText,
    zalo: optionalText,
    website: optionalText,
    email: optionalText,
    emailStatus: optionalText,
    otherEmail: optionalText,
    hotline: optionalText,
    rating: { type: Number, min: 0, max: 5 },
    reviews: { type: Number, min: 0, validate: Number.isSafeInteger },
    latitude: { type: Number, min: -90, max: 90 },
    longitude: { type: Number, min: -180, max: 180 },
    maps: optionalText,
    technology: optionalText,
    pixel: optionalText,
    facebook: optionalText,
    instagram: optionalText,
    linkedin: optionalText,
    tiktok: optionalText,
    youtube: optionalText,
    twitter: optionalText,
  },
  { _id: false, strict: "throw" },
);
const importStats = new Schema(
  {
    valid: count,
    duplicate: count,
    incomplete: count,
    imported: count,
    updated: { ...count, required: false },
    warnings: { ...count, required: false },
    failed: { ...count, required: false },
    possible: { ...count, required: false },
    exact: { ...count, required: false },
  },
  { _id: false, strict: "throw" },
);

function schema(collection: string, definition: SchemaDefinition) {
  return new Schema(definition, {
    collection,
    timestamps: true,
    strict: "throw",
    bufferCommands: false,
  });
}

const users = schema("users", {
  workspaceId,
  displayName: string(),
  email: {
    ...string(254),
    lowercase: true,
    match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  },
  role: choice("manager", "bd"),
  passwordHash: {
    type: String,
    select: false,
    match: /^[a-f0-9]{32}:[a-f0-9]{64}$/,
  },
});
users.index({ workspaceId: 1, email: 1 }, { unique: true });

const workspaces = schema("workspaces", {
  platformConfig: Schema.Types.Mixed,
  platformRevision: { type: Number, min: 0 },
  name: string(),
  importRevision: { type: Number, default: 0 },
  aiRevision: { type: Number, default: 0 },
  aiGroqRate: Schema.Types.Mixed,
  aiGroqRates: Schema.Types.Mixed,
  aiPreferences: Schema.Types.Mixed,
  slug: { ...string(80), lowercase: true, match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/ },
});
workspaces.index({ slug: 1 }, { unique: true });

const merchants = schema("merchants", {
  contactDataScore: { type: Number, min: 0, max: 100 },
  decisionMakerAccessibilityScore: { type: Number, min: 0, max: 100 },
  decisionEvidenceCompleteness: { type: Number, min: 0, max: 100 },
  decisionStage: {
    type: String,
    enum: [
      "unverified",
      "store",
      "roleKnown",
      "identified",
      "direct",
      "discussed",
      "appointment",
      "declined",
      "restricted",
    ],
  },
  decisionRevision: { type: Number, min: 0 },
  decisionUpdatedAt: Date,
  decisionProfile: new Schema(
    {
      role: choice("unknown", "owner", "manager", "staff", "headquarters"),
      authority: choice("unknown", "yes", "no"),
      direct: choice("unknown", "yes", "no"),
      response: choice("unknown", "yes", "no"),
      meeting: choice("unknown", "yes", "no"),
      booked: Boolean,
      simple: choice("unknown", "yes", "no"),
      scope: choice("unknown", "local", "head-office"),
      verifiedLocations: { type: Number, min: 1, max: 10000 },
      businessModel: choice(
        "family",
        "independent",
        "chain",
        "franchise",
        "marketing",
        "unknown",
      ),
      samePhoneZalo: Boolean,
      declined: Boolean,
    },
    { _id: false, strict: "throw" },
  ),
  decisionFactors: [
    new Schema(
      {
        key: choice(
          "authority",
          "direct",
          "response",
          "meeting",
          "simple",
          "address",
        ),
        evidence: choice("unknown", "yes", "no"),
        points: { type: Number, min: 0, max: 30 },
        weight: { type: Number, min: 0, max: 30, required: true },
      },
      { _id: false, strict: "throw" },
    ),
  ],
  businessFitScore: { type: Number, min: 0, max: 100 },
  fitUpperBound: { type: Number, min: 0, max: 100 },
  contactReadiness: {
    freshness: { type: String, enum: ["unknown", "recent", "stale"] },
    decisionMaker: {
      type: String,
      enum: ["unknown", "verified", "unavailable"],
    },
    attempts: { type: Number, min: 0 },
    outcome: { type: String, enum: ["reached", "no-response", "declined"] },
  },
  contactEvidence: {
    verifiedOn: Date,
    outcome: { type: String, enum: ["reached", "no-response", "declined"] },
    declined: Boolean,
  },
  priorityScore: { type: Number, min: 0, max: 100 },
  dataCompleteness: { type: Number, min: 0, max: 100 },
  scoringFingerprint: String,
  scoringRank: { type: Number, enum: [0, 1] },
  scoreFactors: [
    new Schema(
      {
        key: choice(
          "industry",
          "reviews",
          "rating",
          "online",
          "marketing",
          "vouchers",
          "growth",
          "value",
          "policy",
          "trust",
          "decision",
        ),
        label: string(),
        points: { type: Number, min: 0, max: 25 },
        weight: { type: Number, min: 0, max: 25, required: true },
        evidence: string(300),
        state: { type: String, enum: ["positive", "negative", "unknown"] },
      },
      { _id: false, strict: "throw" },
    ),
  ],
  contactFactors: [
    new Schema(
      {
        key: choice("phone", "zalo", "facebook", "email", "address"),
        status: choice(
          "recorded",
          "verified",
          "invalid",
          "missing",
          "restricted",
          "same-contact",
        ),
        points: { type: Number, min: 0, max: 30, required: true },
        weight: { type: Number, min: 0, max: 30, required: true },
      },
      { _id: false, strict: "throw" },
    ),
  ],
  scoreObjections: [
    new Schema(
      {
        key: choice("timing", "capacity", "policy", "unclear-value"),
        points: { type: Number, min: 0, max: 15, required: true },
      },
      { _id: false, strict: "throw" },
    ),
  ],
  scoreRestricted: Boolean,
  scoringEvidence: {
    online: Boolean,
    marketing: Boolean,
    customerGrowth: Boolean,
    valueFit: Boolean,
    policyFit: Boolean,
    trustVerified: Boolean,
    decisionAccess: Boolean,
  },
  verifiedContactChannels: [
    { type: String, enum: ["phone", "zalo", "facebook", "email", "address"] },
  ],
  preliminarySigningScore: { type: Number, min: 0, max: 100 },
  preliminaryContactabilityScore: { type: Number, min: 0, max: 100 },
  priorityLevel: { type: String, enum: ["P1", "P2", "P3", "P4", "P5"] },
  dataConfidence: {
    type: String,
    enum: ["sufficient", "moderate", "insufficient"],
  },
  keySignals: [optionalText],
  scoringVersion: String,
  preliminaryScores: Schema.Types.Mixed,
  hybridScores: Schema.Types.Mixed,
  preliminaryFingerprint: String,
  preliminaryRank: { type: Number, enum: [0, 1] },
  geography: new Schema(
    {
      province: { type: String, maxlength: 160 },
      district: { type: String, maxlength: 160 },
      ward: { type: String, maxlength: 160 },
      street: { type: String, maxlength: 160 },
      houseNumber: { type: String, maxlength: 60 },
      fullAddress: optionalText,
      originalAddress: optionalText,
      normalizedAddress: optionalText,
      legacyDistrict: optionalText,
      currentWard: optionalText,
      legacyWard: optionalText,
      geoMappingSource: String,
      geoMappingVersion: String,
      geoConfidence: { type: String, enum: ["high", "partial", "unknown"] },
      latitude: { type: Number, min: -90, max: 90 },
      longitude: { type: Number, min: -180, max: 180 },
      manual: Boolean,
      keys: {
        province: String,
        district: String,
        ward: String,
        street: String,
      },
    },
    { _id: false, strict: "throw" },
  ),
  contactabilityScore: { type: Number, min: 0, max: 100 },
  aiScore: { type: Number, min: 0, max: 100 },
  aiAt: Date,
  doNotContact: Boolean,
  aiVerifiedNeeds: [
    { type: String, enum: ["voucher", "combo", "creator", "traffic"] },
  ],
  aiVerifiedObjections: [
    { type: String, enum: ["timing", "capacity", "policy", "unclear-value"] },
  ],
  workspaceId,
  code: string(50),
  name: string(),
  category: string(80),
  area: string(80),
  status: choice("new", "contacted", "potential", "archived"),
  source: { type: String, maxlength: 80 },
  verifiedFields: [optionalText],
  verifiedAt: Date,
  importWarnings: [optionalText],
  batchId: { ...ref("ImportBatch"), required: false },
  sourceRow: { ...positiveCount, required: false },
  axio: axioData,
  search: { type: String, maxlength: 16000 },
  duplicateReview: { type: Boolean, default: false },
  identity: {
    phone: optionalText,
    nameAddress: optionalText,
    maps: optionalText,
    place: optionalText,
    coords: optionalText,
  },
});
merchants.index({ workspaceId: 1, code: 1 }, { unique: true });
merchants.index({ workspaceId: 1, aiScore: -1, _id: 1 });
merchants.index({ workspaceId: 1, status: 1, name: 1 });
merchants.index({ workspaceId: 1, name: 1, _id: 1 });
merchants.index({ workspaceId: 1, batchId: 1 });
merchants.index({ workspaceId: 1, category: 1, name: 1 });
merchants.index({
  workspaceId: 1,
  preliminaryRank: 1,
  preliminarySigningScore: -1,
  _id: 1,
});
merchants.index({ workspaceId: 1, preliminaryContactabilityScore: -1, _id: 1 });
merchants.index({ workspaceId: 1, scoringRank: 1, priorityScore: -1, _id: 1 });
merchants.index({ workspaceId: 1, businessFitScore: -1, _id: 1 });
merchants.index({ workspaceId: 1, contactabilityScore: -1, _id: 1 });
merchants.index({
  workspaceId: 1,
  decisionMakerAccessibilityScore: -1,
  _id: 1,
});
for (const field of ["province", "district", "ward", "street"])
  merchants.index({ workspaceId: 1, ["geography.keys." + field]: 1 });
for (const field of ["place", "nameAddress", "phone", "maps", "coords"]) {
  merchants.index({ workspaceId: 1, ["identity." + field]: 1 });
}

const activities = schema("activities", {
  workspaceId,
  merchantId: ref("Merchant"),
  actorId: ref("User"),
  type: choice("call", "visit", "note"),
  outcome: { type: String, enum: ["reached", "no-response", "declined"] },
  occurredAt: date,
  note: { type: String, trim: true, maxlength: 2000 },
});
activities.index({ workspaceId: 1, merchantId: 1, occurredAt: -1 });

const importBatches = schema("import_batches", {
  workspaceId,
  createdBy: { ...ref("User"), required: false },
  source: string(),
  status: choice("pending", "processing", "completed", "failed"),
  rowCount: count,
  fingerprint: { type: String, match: /^[a-f0-9]{64}$/ },
  filename: optionalText,
  sheet: optionalText,
  headers: [optionalText],
  mapping: Schema.Types.Mixed,
  stats: importStats,
  planHash: { type: String, match: /^[a-f0-9]{64}$/ },
  decisions: [{ type: Number, min: 1 }],
  contributor: optionalText,
});
importBatches.index({ workspaceId: 1, createdAt: -1 });
importBatches.index({ workspaceId: 1, source: 1, status: 1, createdAt: -1 });
importBatches.index(
  { workspaceId: 1, fingerprint: 1 },
  {
    unique: true,
    partialFilterExpression: { fingerprint: { $type: "string" } },
  },
);

const rawLeads = schema("raw_leads", {
  workspaceId,
  batchId: ref("ImportBatch"),
  rowNumber: positiveCount,
  name: string(),
  status: choice("pending", "accepted", "rejected"),
  cells: [optionalText],
  issues: [optionalText],
  matches: [
    new Schema(
      { id: string(), name: string(), reasons: [optionalText] },
      { _id: false },
    ),
  ],
  merchantId: { ...ref("Merchant"), required: false },
});
rawLeads.index({ workspaceId: 1, batchId: 1, rowNumber: 1 }, { unique: true });

const assignments = schema("assignments", {
  workspaceId,
  merchantId: ref("Merchant"),
  assigneeId: ref("User"),
  assignedBy: ref("User"),
  status: choice("active", "closed"),
});
assignments.index(
  { workspaceId: 1, merchantId: 1 },
  { unique: true, partialFilterExpression: { status: "active" } },
);
assignments.index({ workspaceId: 1, assigneeId: 1, status: 1 });

const followUps = schema("follow_ups", {
  workspaceId,
  merchantId: ref("Merchant"),
  assigneeId: ref("User"),
  dueAt: date,
  status: choice("open", "done", "cancelled"),
});
followUps.index({ workspaceId: 1, assigneeId: 1, status: 1, dueAt: 1 });

const kpiTargets = schema("kpi_targets", {
  workspaceId,
  userId: ref("User"),
  metric: choice("calls", "visits", "merchants"),
  periodStart: date,
  periodEnd: {
    ...date,
    validate(this: { periodStart: Date }, value: Date) {
      return value > this.periodStart;
    },
  },
  target: count,
});
kpiTargets.index(
  { workspaceId: 1, userId: 1, metric: 1, periodStart: 1 },
  { unique: true },
);

const dataCosts = schema("data_costs", {
  workspaceId,
  batchId: ref("ImportBatch"),
  amountVnd: count,
  recordedAt: date,
  source: string(),
});
dataCosts.index({ workspaceId: 1, recordedAt: -1 });
dataCosts.index({ workspaceId: 1, batchId: 1 });

const auditLogs = schema("audit_logs", {
  workspaceId,
  actorId: { ...ref("User"), required: false },
  action: string(100),
  entityType: string(80),
  entityId: { type: Schema.Types.ObjectId, required: true },
  occurredAt: date,
});
auditLogs.index({ workspaceId: 1, occurredAt: -1 });
auditLogs.index({ workspaceId: 1, entityType: 1, entityId: 1, occurredAt: -1 });

const schemas = {
  User: users,
  Workspace: workspaces,
  Merchant: merchants,
  Activity: activities,
  ImportBatch: importBatches,
  RawLead: rawLeads,
  Assignment: assignments,
  FollowUp: followUps,
  KpiTarget: kpiTargets,
  DataCost: dataCosts,
  AuditLog: auditLogs,
};

const analystRuns = schema("merchant_ai_analyses", {
  provider: { type: String, enum: ["groq", "openai"] },
  scoringVersion: { type: String, maxlength: 80 },
  reservedTokens: { type: Number, min: 0 },
  apiRequests: { type: Number, min: 0, max: 1 },
  reasoningTokens: Number,
  providerCachedTokens: Number,
  savedInputTokens: Number,
  savedOutputTokens: Number,
  failureKind: String,
  modelFallback: Boolean,
  platformVersion: String,
  latencyMs: { type: Number, min: 0 },
  workspaceId,
  merchantId: ref("Merchant"),
  createdBy: { ...ref("User"), required: false },
  status: choice("pending", "completed", "failed", "cache", "playbook"),
  model: string(80),
  merchantDataHash: string(64),
  promptVersion: string(80),
  knowledgeVersion: string(80),
  contactabilityScore: { type: Number, min: 0, max: 100 },
  opportunityScore: { type: Number, min: 0, max: 100 },
  completedAt: Date,
  confidenceLevel: { type: String },
  analysisResult: Schema.Types.Mixed,
  hybrid: Schema.Types.Mixed,
  legacyScoring: Boolean,
  completeness: { type: Number, min: 0, max: 100 },
  inputTokens: Number,
  outputTokens: Number,
  estimatedCostUsd: { type: Number, required: true, min: 0 },
  leaseUntil: Date,
});
analystRuns.index({ workspaceId: 1, merchantId: 1, createdAt: -1 });
analystRuns.index({ workspaceId: 1, provider: 1, createdAt: -1 });
analystRuns.index({ workspaceId: 1, createdAt: -1, createdBy: 1 });
analystRuns.index({
  workspaceId: 1,
  merchantId: 1,
  merchantDataHash: 1,
  status: 1,
  createdAt: -1,
});
const playbooks = schema("merchant_bd_playbooks", {
  workspaceId,
  slug: string(80),
  categories: [String],
  model: String,
  size: String,
  barrier: string(300),
  channel: string(300),
  angle: string(350),
  opening: string(350),
  closing: string(350),
});
playbooks.index({ workspaceId: 1, slug: 1 }, { unique: true });
export const playbookModel =
  mongoose.models.MerchantBdPlaybook ??
  mongoose.model("MerchantBdPlaybook", playbooks);

const analystKnowledge = schema("merchant_ai_knowledge", {
  workspaceId,
  version: { ...positiveCount },
  content: { type: Schema.Types.Mixed, required: true },
  updatedBy: { ...ref("User"), required: false },
});
analystKnowledge.index({ workspaceId: 1 }, { unique: true });
export const analystRunModel =
  mongoose.models.MerchantAiAnalysis ??
  mongoose.model("MerchantAiAnalysis", analystRuns);
export const analystKnowledgeModel =
  mongoose.models.MerchantAiKnowledge ??
  mongoose.model("MerchantAiKnowledge", analystKnowledge);

export const models = Object.fromEntries(
  Object.entries(schemas).map(([name, definition]) => [
    name,
    mongoose.models[name] ?? mongoose.model(name, definition),
  ]),
);
