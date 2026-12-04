import "server-only";
import type { Types } from "mongoose";
import { models } from "@/models";
import {
  platformFields,
  platformSchema,
  type PlatformContext,
} from "@/features/ai-pilot/platform-context";
import { pii } from "@/features/ai-pilot/analyst";

export async function platformConfigFor(workspaceId: Types.ObjectId) {
  const workspace = await models.Workspace.findById(workspaceId)
    .select("platformConfig platformRevision")
    .lean();
  return {
    version: workspace?.platformRevision ?? 0,
    content: platformSchema.parse(workspace?.platformConfig ?? {}),
  };
}
export async function savePlatformConfig(
  workspaceId: Types.ObjectId,
  version: number,
  content: PlatformContext,
) {
  if (
    Object.values(content.facts).some(
      (fact) => fact.share && pii.test(fact.text),
    )
  )
    return 422;
  const match = version
    ? { platformRevision: version }
    : {
        $or: [
          { platformRevision: { $exists: false } },
          { platformRevision: 0 },
        ],
      };
  const result = await models.Workspace.updateOne(
    { _id: workspaceId, ...match },
    { $set: { platformConfig: content, platformRevision: version + 1 } },
    { timestamps: false, runValidators: true },
  );
  return result.matchedCount ? 200 : 409;
}
export function sharedPlatformFacts(context: PlatformContext) {
  return Object.entries(context.facts).flatMap(([key, fact]) =>
    fact.status === "verified" && fact.share && !pii.test(fact.text)
      ? [
          {
            subject: platformFields[key as keyof typeof platformFields],
            text: fact.text,
            updatedOn: fact.updatedOn,
          },
        ]
      : [],
  );
}
