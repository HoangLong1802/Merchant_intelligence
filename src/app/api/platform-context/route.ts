import { NextResponse } from "next/server";
import { z } from "zod";
import { platformSchema } from "@/features/ai-pilot/platform-context";
import { pilotContext, validatesOrigin } from "@/services/local-pilot";
import { savePlatformConfig } from "@/services/platform-context";

export const runtime = "nodejs";
const input = z.strictObject({
  version: z.number().int().nonnegative(),
  content: platformSchema,
});
export async function POST(request: Request) {
  if (!validatesOrigin(request))
    return NextResponse.json(
      { error: "Yêu cầu phải đến từ cùng nguồn đã cấu hình." },
      { status: 403 },
    );
  const length = Number(request.headers.get("content-length"));
  if (!Number.isInteger(length) || length < 1 || length > 18000)
    return NextResponse.json(
      { error: "Yêu cầu vượt giới hạn." },
      { status: 413 },
    );
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      {
        error:
          "Kiểm tra nội dung, nguồn, ngày cập nhật và trạng thái xác minh.",
      },
      { status: 400 },
    );
  try {
    const { workspaceId } = await pilotContext();
    const status = await savePlatformConfig(
      workspaceId,
      parsed.data.version,
      parsed.data.content,
    );
    if (status === 200) return NextResponse.json({ ok: true });
    return NextResponse.json(
      {
        error:
          status === 409
            ? "Cấu hình đã thay đổi. Tải lại trang."
            : "Mục chia sẻ chứa thông tin liên hệ hoặc URL.",
      },
      { status },
    );
  } catch {
    return NextResponse.json(
      { error: "Không lưu được cấu hình." },
      { status: 503 },
    );
  }
}
