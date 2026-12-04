import nextEnv from "@next/env";
import { type Types } from "mongoose";
import { pilotWorkspace } from "../src/config/database.ts";
import { connectMongo, disconnectMongo } from "../src/lib/mongodb.ts";
import { models } from "../src/models/index.ts";
import {
  guessMapping,
  type Axio,
  type Mapping,
} from "../src/features/import/axio.ts";
import { refreshScores } from "../src/services/merchant-scoring.ts";
import {
  enrichGeography,
  geographyVersion,
  parseGeography,
  type Geography,
} from "../src/features/merchants/geography.ts";

nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
try {
  await connectMongo();
  const workspace = await models.Workspace.findOne({ slug: pilotWorkspace })
    .select("_id")
    .lean();
  if (!workspace) throw new Error("Missing workspace");
  const workspaceId = workspace._id;
  await models.Merchant.createIndexes();
  const batches = await models.ImportBatch.find({
    workspaceId,
    status: "completed",
  })
    .select("headers mapping")
    .lean<{ _id: Types.ObjectId; headers?: string[]; mapping?: Mapping }[]>();
  const addressColumns = new Map(
    batches.map((batch) => [
      String(batch._id),
      batch.mapping?.address ?? guessMapping(batch.headers ?? []).address,
    ]),
  );
  const merchants = models.Merchant.find({
    workspaceId,
    "geography.geoMappingVersion": { $ne: geographyVersion },
  })
    .select(
      "_id axio.address axio.latitude axio.longitude batchId sourceRow geography",
    )
    .lean<
      {
        _id: Types.ObjectId;
        axio?: Axio;
        batchId?: Types.ObjectId;
        sourceRow?: number;
        geography?: Geography;
      }[]
    >()
    .cursor();
  let updated = 0;
  const stats = { province: 0, district: 0, ward: 0, street: 0 };
  for await (const merchant of merchants) {
    const column = addressColumns.get(String(merchant.batchId));
    const original =
      merchant.geography?.fullAddress ||
      column === undefined ||
      !merchant.sourceRow
        ? null
        : await models.RawLead.findOne({
            workspaceId,
            batchId: merchant.batchId,
            rowNumber: merchant.sourceRow,
            merchantId: merchant._id,
          })
            .select("cells")
            .lean<{ cells: string[] }>();
    const geography = merchant.geography?.manual
      ? enrichGeography(merchant.geography)
      : parseGeography(
          merchant.geography?.originalAddress ||
            merchant.geography?.fullAddress ||
            (column === undefined ? undefined : original?.cells[column]) ||
            merchant.axio?.address,
          merchant.axio?.latitude,
          merchant.axio?.longitude,
        );
    const result = await models.Merchant.updateOne(
      {
        _id: merchant._id,
        workspaceId,
        "geography.geoMappingVersion": { $ne: geographyVersion },
        "geography.manual": merchant.geography?.manual ?? { $ne: true },
      },
      { $set: { geography } },
      { timestamps: false, runValidators: true },
    );
    updated += result.modifiedCount;
    if (result.modifiedCount) {
      for (const field of Object.keys(stats) as (keyof typeof stats)[])
        if (geography[field]) stats[field]++;
    }
  }
  const scored = await refreshScores(workspaceId);
  const unknownDistrict = await models.Merchant.countDocuments({
    workspaceId,
    "geography.keys.district": { $exists: false },
  });
  console.log(
    JSON.stringify({ updated, scored, unknownDistrict, identified: stats }),
  );
} catch (error) {
  console.error(
    "Không thể cập nhật địa lý trên Atlas.",
    (error as { code?: number })?.code ?? "",
  );
  process.exitCode = 1;
} finally {
  await disconnectMongo();
}
