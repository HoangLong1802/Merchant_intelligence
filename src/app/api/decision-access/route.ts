import { NextResponse } from "next/server";
import { z } from "zod";
import { decisionProfileSchema } from "@/features/merchants/decision-access";
import type { ScoringInput } from "@/features/merchants/scoring";
import { models } from "@/models";
import { pilotContext, validatesOrigin } from "@/services/local-pilot";
import {
  outreachHistory,
  scoringCategories,
  scoringFields,
  scoringInputFields,
} from "@/services/merchant-scoring";
import { visibleMerchants } from "@/services/pilot-catalog";

export const runtime = "nodejs";
const requestSchema = z.strictObject({
  id: z.string().regex(/^[a-f0-9]{24}$/),
  revision: z.number().int().min(0),
  profile: decisionProfileSchema,
});
const reply = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  if (!validatesOrigin(request))
    return reply(
      { error: "Chỉ chấp nhận yêu cầu cùng nguồn đã cấu hình." },
      403,
    );
  const length = Number(request.headers.get("content-length"));
  if (!Number.isInteger(length) || length < 1 || length > 5000)
    return reply({ error: "Dữ liệu cập nhật vượt giới hạn." }, 413);
  const parsed = requestSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return reply(
      {
        error:
          parsed.error.issues[0]?.code === "custom"
            ? parsed.error.issues[0].message
            : "Dữ liệu tiếp cận không hợp lệ.",
      },
      400,
    );
  const { id, revision, profile } = parsed.data;
  try {
    const { workspaceId } = await pilotContext();
    const filter = { ...(await visibleMerchants(workspaceId)), _id: id };
    const existing = await models.Merchant.findOne(filter)
      .select(scoringInputFields + " decisionRevision updatedAt")
      .lean<ScoringInput & { decisionRevision?: number; updatedAt?: Date }>();
    if (!existing) return reply({ error: "Không tìm thấy cửa hàng." }, 404);
    const conflict = () =>
      reply({ error: "Hồ sơ vừa được cập nhật. Tải lại và thử lại." }, 409);
    if ((existing.decisionRevision ?? 0) !== revision) return conflict();
    const [categories, history] = await Promise.all([
      scoringCategories(workspaceId),
      outreachHistory(workspaceId),
    ]);
    const score = scoringFields(
      { ...existing, decisionProfile: profile, outreach: history.get(id) },
      categories,
    );
    const result = await models.Merchant.updateOne(
      {
        ...filter,
        updatedAt: existing.updatedAt ?? { $exists: false },
        decisionRevision: existing.decisionRevision ?? { $exists: false },
      },
      {
        $set: {
          decisionProfile: profile,
          decisionRevision: revision + 1,
          decisionUpdatedAt: new Date(),
          ...score,
        },
      },
      { runValidators: true },
    );
    return result.matchedCount
      ? reply({ ok: true, revision: revision + 1 })
      : conflict();
  } catch {
    return reply({ error: "Chưa lưu được bằng chứng tiếp cận." }, 503);
  }
}
