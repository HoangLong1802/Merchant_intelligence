import { createHash } from "node:crypto";
import type { ClientSession, Types } from "mongoose";
import { analystKnowledgeModel, models } from "../models/index.ts";
import { aiConfig, groqModels } from "../config/ai.ts";
import {
  hybridContextVersion,
  hybridVersion,
  preliminaryAssessment,
} from "../features/merchants/hybrid-scoring.ts";
import {
  knowledgeSchema,
  type Knowledge,
  scoringPromptVersion,
  signalsFor,
} from "../features/ai-pilot/analyst.ts";
import {
  scoreMerchant,
  scoringVersion,
  type OutreachOutcome,
  type ScoringInput,
} from "../features/merchants/scoring.ts";

import { approvedContext } from "../features/ai-pilot/compact-context.ts";
import {
  platformSchema,
  type PlatformContext,
} from "../features/ai-pilot/platform-context.ts";

export const scoringInputFields =
  "name category area status axio geography doNotContact aiVerifiedNeeds aiVerifiedObjections scoringEvidence verifiedContactChannels contactEvidence decisionProfile";

export async function outreachHistory(
  workspaceId: Types.ObjectId,
  session?: ClientSession,
) {
  const query = models.Activity.aggregate<{
    _id: Types.ObjectId;
    attempts: number;
    lastOutcome?: OutreachOutcome;
    refused: boolean;
  }>([
    { $match: { workspaceId, type: { $in: ["call", "visit"] } } },
    {
      $set: {
        knownOutcome: {
          $in: ["$outcome", ["reached", "no-response", "declined"]],
        },
      },
    },
    {
      $group: {
        _id: "$merchantId",
        attempts: { $sum: 1 },
        lastOutcome: {
          $top: {
            sortBy: { knownOutcome: -1, occurredAt: -1, _id: -1 },
            output: "$outcome",
          },
        },
        refused: { $max: { $eq: ["$outcome", "declined"] } },
      },
    },
  ]);
  if (session) query.session(session);
  return new Map(
    (await query).map(
      ({ _id, attempts, lastOutcome, refused }) =>
        [
          String(_id),
          { attempts, lastOutcome: lastOutcome || undefined, refused },
        ] as const,
    ),
  );
}

export async function scoringCategories(
  workspaceId: Types.ObjectId,
  session?: ClientSession,
) {
  const query = analystKnowledgeModel
    .findOne({ workspaceId })
    .select("content");
  if (session) query.session(session);
  const knowledge = await query.lean();
  return knowledgeSchema.parse(knowledge?.content ?? {}).approvedCategories;
}
export function scoringFields(
  input: ScoringInput,
  categories: readonly string[],
) {
  const result = scoreMerchant(input, categories);
  const signals = signalsFor(input);
  const preliminaryScores = preliminaryAssessment(
    result,
    signals.websiteRecorded,
    signals.social.length > 0,
  );
  return {
    ...result,
    preliminaryScores,
    scoringRank:
      result.scoreRestricted || result.priorityScore === null ? 1 : 0,
    scoringFingerprint: createHash("sha256")
      .update(
        JSON.stringify([result, signals, preliminaryScores, hybridVersion]),
      )
      .digest("hex"),
  };
}

export async function refreshScores(workspaceId: Types.ObjectId) {
  const [categories, history] = await Promise.all([
    scoringCategories(workspaceId),
    outreachHistory(workspaceId),
  ]);
  const cursor = models.Merchant.find({ workspaceId })
    .select(scoringInputFields + " updatedAt scoringFingerprint")
    .lean<
      (ScoringInput & {
        _id: Types.ObjectId;
        updatedAt?: Date;
        scoringFingerprint?: string;
      })[]
    >()
    .cursor();
  let pending = [];
  let updated = 0;
  for await (const merchant of cursor) {
    const next = scoringFields(
      { ...merchant, outreach: history.get(String(merchant._id)) },
      categories,
    );
    if (next.scoringFingerprint === merchant.scoringFingerprint) continue;
    pending.push({
      updateOne: {
        filter: {
          workspaceId,
          _id: merchant._id,
          updatedAt: merchant.updatedAt ?? { $exists: false },
          scoringFingerprint: merchant.scoringFingerprint ?? {
            $exists: false,
          },
        },
        update: { $set: next },
        timestamps: false as const,
      },
    });
    if (pending.length < 250) continue;
    updated += (await models.Merchant.bulkWrite(pending)).modifiedCount;
    pending = [];
  }
  if (pending.length)
    updated += (await models.Merchant.bulkWrite(pending)).modifiedCount;
  return updated;
}

export function activeHybridContext(
  knowledgeVersion: number,
  platformVersion: number,
  cfg = aiConfig(),
) {
  return hybridContextVersion(
    knowledgeVersion,
    platformVersion,
    cfg.AI_HYBRID_RULE_WEIGHT,
    groqModels[1],
    scoringPromptVersion + "/" + scoringVersion,
  );
}

export function compactHybridContext(
  knowledge: Knowledge,
  platform: PlatformContext,
  cfg = aiConfig(),
) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        scoringVersion,
        cfg.AI_HYBRID_RULE_WEIGHT,
        knowledge.approvedCategories.slice().sort(),
        approvedContext(knowledge, platform),
      ]),
    )
    .digest("hex");
}
export async function portfolioHybridContext(workspaceId: Types.ObjectId) {
  const [knowledge, workspace] = await Promise.all([
    analystKnowledgeModel
      .findOne({ workspaceId })
      .select("version content")
      .lean(),
    models.Workspace.findById(workspaceId)
      .select("platformRevision platformConfig")
      .lean(),
  ]);
  try {
    return [
      activeHybridContext(
        knowledge?.version ?? 0,
        workspace?.platformRevision ?? 0,
      ),
      compactHybridContext(
        knowledgeSchema.parse(knowledge?.content ?? {}),
        platformSchema.parse(workspace?.platformConfig ?? {}),
      ),
    ];
  } catch {
    return [];
  }
}

export function displayScores(context: string[]) {
  return {
    $cond: [
      {
        $and: [
          { $in: ["$hybridScores.context", context] },
          { $eq: ["$hybridScores.fingerprint", "$scoringFingerprint"] },
          { $ne: ["$scoreRestricted", true] },
        ],
      },
      "$hybridScores.assessment",
      "$preliminaryScores",
    ],
  };
}
