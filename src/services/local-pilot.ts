import { headers } from "next/headers";
import { pilotWorkspace } from "@/config/database";
import { connectMongo } from "@/lib/mongodb";
import { models } from "@/models";
import type { Types } from "mongoose";

const loopback = /^127\.0\.0\.1:3000$/;
export function isLocalHost(host: string | null) {
  return host !== null && loopback.test(host);
}
function isAllowedHost(host: string | null) {
  if (isLocalHost(host)) return true;
  const renderHost = process.env.RENDER_EXTERNAL_HOSTNAME;
  return (
    process.env.RENDER === "true" &&
    host !== null &&
    renderHost !== undefined &&
    host.toLowerCase() === renderHost.toLowerCase()
  );
}
export function validatesOrigin(request: Request) {
  const host = request.headers.get("host");
  if (
    !isAllowedHost(host) ||
    (request.headers.has("x-forwarded-host") &&
      request.headers.get("x-forwarded-host")?.toLowerCase() !==
        host?.toLowerCase())
  )
    return false;
  const origin = request.headers.get("origin");
  try {
    if (origin === null) return false;
    const parsedOrigin = new URL(origin);
    return (
      parsedOrigin.origin === origin &&
      parsedOrigin.host.toLowerCase() === host?.toLowerCase() &&
      (process.env.RENDER === "true"
        ? parsedOrigin.protocol === "https:"
        : /^https?:$/.test(parsedOrigin.protocol))
    );
  } catch {
    return false;
  }
}
export async function pilotContext() {
  const request = await headers();
  const host = request.get("host");
  if (
    !isAllowedHost(host) ||
    (request.has("x-forwarded-host") &&
      request.get("x-forwarded-host")?.toLowerCase() !== host?.toLowerCase())
  ) {
    throw new Error("Chế độ database chỉ khả dụng trên host đã cấu hình.");
  }
  await connectMongo();
  const workspace = await models.Workspace.findOne({ slug: pilotWorkspace })
    .select("_id")
    .lean<{ _id: Types.ObjectId }>();
  if (!workspace)
    throw new Error("Chưa khởi tạo workspace. Chạy npm run db:init.");
  return { workspaceId: workspace._id };
}
