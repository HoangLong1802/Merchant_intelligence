import { NextResponse } from "next/server";
import { z } from "zod";
import { models } from "@/models";
import { filtersSchema, geoFilterSchema } from "@/features/merchants/catalog";
import {
  geographyInput,
  enrichGeography,
} from "@/features/merchants/geography";
import { pilotContext, validatesOrigin } from "@/services/local-pilot";
import {
  scoringCategories,
  outreachHistory,
  scoringFields,
  scoringInputFields,
} from "@/services/merchant-scoring";
import type { ScoringInput } from "@/features/merchants/scoring";
import {
  catalogQuery,
  catalogSort,
  geoOptions,
  visibleMerchants,
} from "@/services/pilot-catalog";

export const runtime = "nodejs";
const input = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("options"), filters: geoFilterSchema }),
  z.strictObject({ action: z.literal("select"), filters: filtersSchema }),
  z.strictObject({
    action: z.literal("update"),
    id: z.string().regex(/^[a-f0-9]{24}$/),
    geography: geographyInput,
  }),
]);
const reply = (data: object, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  if (!validatesOrigin(request))
    return reply({ error: "Yêu cầu phải đến từ cùng nguồn đã cấu hình." }, 403);
  const size = Number(request.headers.get("content-length"));
  if (!Number.isInteger(size) || size < 1 || size > 72000)
    return reply({ error: "Yêu cầu vượt giới hạn." }, 413);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return reply(
      {
        error:
          parsed.error.issues[0]?.code === "custom"
            ? parsed.error.issues[0].message
            : "Dữ liệu địa lý hoặc bộ lọc không hợp lệ.",
      },
      400,
    );
  const data = parsed.data;
  try {
    const { workspaceId } = await pilotContext();
    if (data.action === "options")
      return reply({ options: await geoOptions(workspaceId, data.filters) });
    if (data.action === "select") {
      const { query, assessment } = await catalogQuery(
        data.filters,
        workspaceId,
      );
      const ids = await models.Merchant.aggregate([
        { $match: query },
        { $set: { displayScores: assessment } },
        { $sort: catalogSort(data.filters) },
        { $project: { _id: 1 } },
      ]);
      return reply({ ids: ids.map(({ _id }) => String(_id)) });
    }
    const filter = { ...(await visibleMerchants(workspaceId)), _id: data.id };
    const existing = await models.Merchant.findOne(filter)
      .select(scoringInputFields + " updatedAt")
      .lean<ScoringInput & { updatedAt?: Date }>();
    if (!existing) return reply({ error: "Không tìm thấy Merchant." }, 404);
    const { latitude, longitude, ...parts } = data.geography;
    const original =
      existing.geography?.originalAddress ??
      existing.geography?.fullAddress ??
      existing.axio?.address;
    const geography = enrichGeography({
      ...parts,
      fullAddress: original,
      originalAddress: original,
      ...(latitude !== null && { latitude }),
      ...(longitude !== null && { longitude }),
      manual: true,
    });
    const verifiedContactChannels =
      existing.verifiedContactChannels?.filter(
        (channel) => channel !== "address",
      ) ?? [];
    const score = scoringFields(
      {
        ...existing,
        geography,
        verifiedContactChannels,
        outreach: (await outreachHistory(workspaceId)).get(data.id),
      },
      await scoringCategories(workspaceId),
    );
    const updated = await models.Merchant.updateOne(
      { ...filter, updatedAt: existing.updatedAt ?? { $exists: false } },
      { $set: { geography, verifiedContactChannels, ...score } },
      { runValidators: true },
    );
    return updated.matchedCount
      ? reply({ ok: true })
      : reply({ error: "Hồ sơ vừa thay đổi. Hãy tải lại trang." }, 409);
  } catch {
    return reply({ error: "Không xử lý được địa lý trên MongoDB." }, 503);
  }
}
