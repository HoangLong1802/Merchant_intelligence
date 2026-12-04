import nextEnv from "@next/env";
import { pilotWorkspace } from "../src/config/database.ts";
import { scoringVersion } from "../src/features/merchants/scoring.ts";
import { connectMongo, disconnectMongo } from "../src/lib/mongodb.ts";
import { models, analystRunModel } from "../src/models/index.ts";
import { refreshScores } from "../src/services/merchant-scoring.ts";

nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
try {
  await connectMongo();
  const workspace = await models.Workspace.findOne({ slug: pilotWorkspace })
    .select("_id")
    .lean();
  if (!workspace) throw new Error("Missing workspace");
  const workspaceId = workspace._id;
  await models.Merchant.createIndexes();
  const updated = await refreshScores(workspaceId);
  const legacy = await analystRunModel.updateMany(
    {
      workspaceId,
      scoringVersion: { $ne: scoringVersion },
      legacyScoring: { $ne: true },
    },
    { $set: { legacyScoring: true } },
    { timestamps: false },
  );
  const [total, scored, completed] = await Promise.all([
    models.Merchant.countDocuments({ workspaceId }),
    models.Merchant.countDocuments({ workspaceId, scoringVersion }),
    analystRunModel.countDocuments({ workspaceId, status: "completed" }),
  ]);
  if (total !== scored) throw new Error("Incomplete scoring migration");
  console.log(
    JSON.stringify({
      scoringVersion,
      updated,
      total,
      scored,
      legacyMarked: legacy.modifiedCount,
      completed,
    }),
  );
} catch (error) {
  console.error(
    "Không thể hoàn tất tính lại điểm.",
    (error as { code?: number })?.code ?? "",
  );
  process.exitCode = 1;
} finally {
  await disconnectMongo();
}
