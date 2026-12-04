import { NextResponse } from "next/server";
import { exportInput, merchantWorkbook } from "@/services/merchant-export";
import { pilotContext, validatesOrigin } from "@/services/local-pilot";

export const runtime = "nodejs";
export async function POST(request: Request) {
  if (!validatesOrigin(request))
    return NextResponse.json(
      { error: "Chỉ chấp nhận yêu cầu cùng nguồn đã cấu hình." },
      { status: 403 },
    );
  const length = Number(request.headers.get("content-length"));
  if (!Number.isInteger(length) || length < 1 || length > 2 * 1024 * 1024)
    return NextResponse.json(
      { error: "Yêu cầu xuất vượt giới hạn." },
      { status: 413 },
    );
  const parsed = exportInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      { error: "Phạm vi xuất không hợp lệ." },
      { status: 400 },
    );
  try {
    const { workspaceId } = await pilotContext();
    const workbook = await merchantWorkbook(workspaceId, parsed.data);
    return new NextResponse(workbook, {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="merchant-database.xlsx"',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Không thể tạo Excel từ dữ liệu MongoDB." },
      { status: 503 },
    );
  }
}
