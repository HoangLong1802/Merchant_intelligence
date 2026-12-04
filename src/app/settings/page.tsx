import type { Metadata } from "next";
import { AnalystSettings } from "@/features/ai-pilot/analyst-settings";
import { analystSettings } from "@/services/merchant-analyst";
import { pilotContext } from "@/services/local-pilot";
import { platformConfigFor } from "@/services/platform-context";
import { PlatformSettings } from "@/features/ai-pilot/platform-settings";

export const metadata: Metadata = { title: "Cài đặt" };

export default async function SettingsPage() {
  const context = await pilotContext().catch(() => null);
  const analyst = context ? await analystSettings().catch(() => null) : null;
  const platform = context
    ? await platformConfigFor(context.workspaceId).catch(() => null)
    : null;
  return (
    <>
      <div className="page-heading">
        <h1>Cài đặt</h1>
      </div>
      <div className="settings-grid">
        <section className="panel panel-body">
          <h2>Kết nối dữ liệu</h2>
          <p role="status">
            {context
              ? "Đã kết nối MongoDB Atlas · merchant_crm_pilot"
              : "Chưa kết nối được MongoDB Atlas hoặc workspace."}
          </p>
        </section>
        {platform && <PlatformSettings initial={platform} />}
        {analyst ? (
          <AnalystSettings details={analyst} />
        ) : (
          context && (
            <section className="panel panel-body" role="alert">
              Chưa tải được cấu hình hoặc kiến thức AI.
            </section>
          )
        )}
      </div>
    </>
  );
}
