import { NextResponse } from "next/server";
import { z } from "zod";
import { validatesOrigin } from "@/services/local-pilot";
import {
  analyzeMerchant,
  saveAnalystKnowledge,
  latestAnalysis,
  saveAiPreferences,
  usePlaybook,
} from "@/services/merchant-analyst";
import { knowledgeSchema } from "@/features/ai-pilot/analyst";
import { aiPreferences } from "@/config/ai";
export const runtime = "nodejs";
const input = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("latest"),
      id: z.string().regex(/^[a-f0-9]{24}$/),
    })
    .strict(),
  z
    .object({
      action: z.literal("analyze"),
      force: z.boolean().optional(),
      id: z.string().regex(/^[a-f0-9]{24}$/),
    })
    .strict(),
  z.strictObject({
    action: z.literal("preferences"),
    preferences: aiPreferences,
  }),
  z.strictObject({
    action: z.literal("playbook"),
    id: z.string().regex(/^[a-f0-9]{24}$/),
  }),
  z
    .object({
      action: z.literal("knowledge"),
      version: z.number().int().nonnegative(),
      content: knowledgeSchema,
    })
    .strict(),
]);
const json = (value: object, status = 200) =>
  NextResponse.json(value, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
export async function POST(request: Request) {
  if (!validatesOrigin(request))
    return json(
      { error: "Chỉ chấp nhận yêu cầu cùng nguồn đã cấu hình." },
      403,
    );
  const size = Number(request.headers.get("content-length"));
  if (!Number.isInteger(size) || size < 1 || size > 24000)
    return json({ error: "Yêu cầu vượt giới hạn." }, 413);
  let data;
  try {
    data = input.parse(await request.json());
  } catch {
    return json({ error: "Yêu cầu không hợp lệ." }, 400);
  }
  try {
    if (data.action === "latest") {
      const current = await latestAnalysis(data.id);
      if (!current.allowed)
        return json({ error: "Không tìm thấy Merchant trong database." }, 404);
      return json({ result: current.result, cached: true });
    }
    if (data.action === "preferences") {
      const saved = await saveAiPreferences(data.preferences);
      return saved
        ? json({ ok: true })
        : json({ error: "Không tìm thấy workspace." }, 404);
    }
    if (data.action === "playbook") {
      const { status, ...result } = await usePlaybook(data.id);
      return json(result, status);
    }
    if (data.action === "analyze") {
      const { status, ...result } = await analyzeMerchant(data.id, data.force);
      const reply = json(result, status);
      if ("retryAfter" in result && result.retryAfter)
        reply.headers.set("Retry-After", String(result.retryAfter));
      return reply;
    }
    const status = await saveAnalystKnowledge(data.version, data.content);
    return status === 200
      ? json({ ok: true })
      : json(
          {
            error:
              status === 409
                ? "Kiến thức đã thay đổi. Tải lại trang."
                : "Nội dung chia sẻ chứa dấu hiệu thông tin liên hệ hoặc URL.",
          },
          status,
        );
  } catch {
    return json(
      {
        error: "Không thể đọc hoặc cập nhật dữ liệu phân tích trên MongoDB.",
      },
      503,
    );
  }
}
