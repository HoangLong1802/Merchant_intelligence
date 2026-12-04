import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  fields,
  normalizePhone,
  safeLink,
  type Field,
} from "@/features/import/axio";
import { CopyPhone } from "@/features/merchants/copy-phone";
import { DecisionEditor } from "@/features/merchants/decision-editor";
import { GeoEditor } from "@/features/merchants/geo-editor";
import { ScoreDetails } from "@/features/merchants/score-details";
import {
  MerchantPriority,
  MerchantRating,
  MerchantScoreGrid,
} from "@/features/merchants/merchant-summary";
import { statuses } from "@/features/merchants/catalog";
import { getDetail } from "@/services/pilot-catalog";
import { latestAnalysis } from "@/services/merchant-analyst";
import { AnalystPanel, AnalystResult } from "@/features/ai-pilot/analyst-panel";

const social = [
  "website",
  "facebook",
  "instagram",
  "linkedin",
  "tiktok",
  "youtube",
  "twitter",
] as const;
function Fields({
  values,
}: {
  values: [string, string | number | undefined][];
}) {
  return (
    <dl className="detail-fields">
      {values.map(([label, value], index) => (
        <div key={index}>
          <dt>{label}</dt>
          <dd>{value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export default async function MerchantDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  let detail;
  try {
    detail = await getDetail((await params).id);
  } catch {
    return (
      <div className="panel panel-body" role="alert">
        <h1>Chưa thể tải cửa hàng</h1>
        <p>Kiểm tra kết nối MongoDB và thử lại.</p>
        <Link href="/merchants">Về danh sách cửa hàng</Link>
      </div>
    );
  }
  if (!detail) notFound();
  const { merchant: m, raw, batch, activity } = detail;
  const analysis = await latestAnalysis(m.id).catch(() => ({
    allowed: false,
    enabled: false,
    result: null,
  }));
  const a = m.axio ?? {};
  const phone =
    normalizePhone(a.phone ?? "") || normalizePhone(a.hotline ?? "");
  const values = (keys: Field[]): [string, string | number | undefined][] =>
    keys.map((key) => [fields[key], a[key]]);
  return (
    <div className="merchant-profile">
      <Link className="merchant-link profile-back" href="/merchants">
        <ArrowLeft size={17} aria-hidden /> Tất cả cửa hàng
      </Link>
      <section
        className="panel panel-body profile-overview"
        aria-label="Tổng quan"
      >
        <div className="profile-heading">
          <div>
            <h1>{m.name}</h1>
            <p>
              {m.category} ·{" "}
              {statuses[m.status as keyof typeof statuses] ?? m.status}
            </p>
          </div>
          <MerchantPriority merchant={m} />
        </div>
        <p>{m.geography?.originalAddress ?? a.address ?? "Chưa có địa chỉ"}</p>
        <MerchantRating merchant={m} />
        <MerchantScoreGrid merchant={m} />
      </section>
      <AnalystPanel
        merchant={m}
        initial={analysis}
        restricted={m.scoreRestricted}
      />
      <details className="panel merchant-accordion">
        <summary>Thông tin liên hệ</summary>
        <Fields
          values={values([
            "phone",
            "phoneType",
            "hotline",
            "zalo",
            "email",
            "emailStatus",
            "otherEmail",
            ...social,
          ])}
        />
        <div className="catalog-actions">
          {phone && <CopyPhone phone={phone} />}
          {social.map((field) => {
            const href = a[field] && safeLink(a[field], field);
            return (
              href && (
                <Button variant="outline" asChild key={field}>
                  <a href={href} target="_blank" rel="noopener noreferrer">
                    <ExternalLink size={16} aria-hidden /> {fields[field]}
                  </a>
                </Button>
              )
            );
          })}
        </div>
      </details>
      <details className="panel merchant-accordion">
        <summary>Phân tích chuyên sâu</summary>
        <ScoreDetails score={m} />
        <DecisionEditor
          id={m.id}
          initial={m.decisionProfile}
          revision={m.decisionRevision}
        />
        {analysis.result && !m.scoreRestricted && (
          <AnalystResult result={analysis.result} cached />
        )}
        <GeoEditor id={m.id} geography={m.geography} address={a.address} />
        <Fields
          values={[
            ["Khu vực", m.area],
            ["Tỉnh / Thành phố", m.geography?.province],
            ["Quận / Khu vực", m.geography?.district],
            ["Phường / Xã", m.geography?.ward],
            ["Phường hiện hành", m.geography?.currentWard],
            ["Tên đường", m.geography?.street],
            ...values(["latitude", "longitude", "maps", "technology", "pixel"]),
          ]}
        />
        <h3>Lịch sử hoạt động</h3>
        {activity.length ? (
          <ul className="history-list">
            {activity.map((item) => (
              <li key={String(item._id)}>
                <strong>
                  {(
                    {
                      call: "Cuộc gọi",
                      visit: "Ghé thăm",
                      note: "Ghi chú",
                    } as Record<string, string>
                  )[item.type] ?? item.type}
                </strong>
                <span>
                  {new Date(item.occurredAt).toLocaleString("vi-VN")} ·{" "}
                  {item.note ?? "—"}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p>Chưa có hoạt động.</p>
        )}
      </details>
      <details className="panel merchant-accordion">
        <summary>Dữ liệu gốc</summary>
        <Fields
          values={[
            ["Mã Merchant", m.code],
            ["Nguồn", m.source],
            ["Lượt nhập", batch ?? m.batchId],
            ["Dòng nguồn", m.sourceRow],
            ...values(["ordinal"]),
            [
              "Rà soát trùng lặp",
              m.duplicateReview ? "Cần xác minh" : undefined,
            ],
          ]}
        />
        {!!m.importWarnings?.length && (
          <ul className="history-list">
            {m.importWarnings.map((warning, index) => (
              <li key={index}>{warning}</li>
            ))}
          </ul>
        )}
        {raw && (
          <Fields
            values={raw.headers.map((label, index) => [
              label || "Cột " + (index + 1),
              raw.cells[index] || undefined,
            ])}
          />
        )}
      </details>
    </div>
  );
}
