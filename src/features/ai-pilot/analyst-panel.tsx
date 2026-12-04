"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { visibleScore } from "@/features/merchants/merchant-summary";
import { PlaybookPanel } from "./playbook-panel";
import { QuickBrief } from "./quick-brief";
import type { Merchant } from "@/features/merchants/catalog";
import { MerchantActions } from "@/features/merchants/merchant-actions";
import { Button } from "@/components/ui/button";
import { businessModels } from "@/features/merchants/decision-access";
import type { latestAnalysis } from "@/services/merchant-analyst";

export function AnalystPanel({
  merchant,
  initial,
  restricted,
}: {
  merchant: Merchant;
  restricted?: boolean;
  initial: Awaited<ReturnType<typeof latestAnalysis>>;
}) {
  const router = useRouter();
  const result = initial.result;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [cached, setCached] = useState(false);
  const [quota, setQuota] = useState(false);
  async function run(force = false) {
    setBusy(true);
    setMessage("");
    setQuota(false);
    try {
      const response = await fetch("/api/merchant-analyst", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "analyze",
          id: merchant.id,
          ...(force && { force: true }),
        }),
      });
      const data = await response.json();
      if (response.status === 429) setQuota(true);
      if (!response.ok)
        throw new Error(
          data.error +
            (data.retryAfter
              ? " Thử lại sau " + data.retryAfter + " giây."
              : ""),
        );
      setCached(Boolean(data.cached));
      router.refresh();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Không thể phân tích.",
      );
    } finally {
      setBusy(false);
    }
  }
  const a = result?.analysisResult;
  return (
    <section
      className="panel panel-body ai-pilot"
      aria-label="AI Merchant Analyst"
    >
      <div className="section-heading">
        <div>
          <h2>Chiến thuật BD</h2>
        </div>
        {initial.allowed && (
          <div className="catalog-actions">
            <Button
              type="button"
              disabled={busy || !initial.enabled || restricted}
              onClick={() => void run()}
            >
              {busy ? "Đang phân tích…" : "Phân tích AI"}
            </Button>
            {result && (
              <Button
                type="button"
                variant="outline"
                disabled={busy || !initial.enabled || restricted}
                onClick={() => void run(true)}
              >
                Phân tích lại
              </Button>
            )}
          </div>
        )}
      </div>
      {initial.allowed && !initial.enabled && <p>AI chưa khả dụng.</p>}
      {!initial.allowed && <p role="alert">Chưa tải được phân tích đã lưu.</p>}
      {message && <p role="alert">{message}</p>}
      {result && !result.hybridCurrent && <p>Kết quả đã lưu thuộc dữ liệu hoặc cấu hình trước đó.</p>}
      {busy && <p role="status">Đang tạo phân tích, tối đa 30 giây.</p>}
      {restricted ? (
        <p>Hồ sơ đang hạn chế tiếp cận.</p>
      ) : result && a ? (
        <QuickBrief analysis={a} saved={cached || !a.quickBrief} />
      ) : (
        initial.allowed && <p>Chưa phân tích.</p>
      )}
      {!restricted && <PlaybookPanel id={merchant.id} recommended={quota} />}
      <MerchantActions merchant={merchant} analysis={a} profile />
    </section>
  );
}

export type AnalysisView = NonNullable<
  Awaited<ReturnType<typeof latestAnalysis>>["result"]
>;
export function AnalystResult({
  result,
  cached,
}: {
  result: AnalysisView;
  cached: boolean;
}) {
  const a = result.analysisResult;
  const breakdown = result.hybrid;
  return (
    <div className="ai-form">
      <p>
        {new Date(result.createdAt).toLocaleString("vi-VN", {
          timeZone: "Asia/Bangkok",
        })}{" "}
        · Kiến thức v{result.knowledgeVersion}
        {cached ? " · Kết quả đã lưu" : ""}
      </p>
      {result.legacyScoring && (
        <p>
          Tư vấn đã lưu · phiên bản {result.analysisScoringVersion}. Điểm trên
          hồ sơ dùng quy tắc tiếp cận người quyết định hiện tại.
        </p>
      )}
      {result.hybrid && !result.hybridCurrent && (
        <p>Đánh giá Hybrid thuộc dữ liệu hoặc cấu hình trước đó.</p>
      )}
      <p>{a.summary}</p>
      {breakdown &&
        a.contextualScores &&
        breakdown.assessment.source === "hybrid" && (
          <details>
            <summary>So sánh điểm sơ bộ, Groq và Hybrid</summary>
            <dl className="detail-fields">
              {(
                [
                  ["Độ phù hợp SOLASO", "businessFitScore"],
                  ["Tiếp cận người quyết định", "contactabilityScore"],
                  ["Tiềm năng ký kết", "signingPotentialScore"],
                ] as const
              ).map(([label, key]) => (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd>
                    Sơ bộ {visibleScore(breakdown.preliminary[key])} · Groq{" "}
                    {visibleScore(a.contextualScores?.[key])} · Hybrid{" "}
                    {visibleScore(breakdown.assessment[key])}
                  </dd>
                </div>
              ))}
            </dl>
          </details>
        )}
      {a.decisionAnalysis && (
        <dl className="detail-fields">
          <div>
            <dt>Giả thuyết loại hình</dt>
            <dd>
              {a.decisionAnalysis.hypotheses
                .map((model) => businessModels[model])
                .join(" · ") || businessModels.unknown}
            </dd>
          </div>
          {[
            ["Kênh có thể thuộc về ai", a.decisionAnalysis.channelOwner],
            ["Cần xác minh người quyết định", a.decisionAnalysis.verify],
            ["Gọi điện hay đến cửa hàng", a.decisionAnalysis.route],
            ["Có cần liên hệ trụ sở", a.decisionAnalysis.headquarters],
            ["Cách xin trình bày SOLASO", a.decisionAnalysis.presentation],
          ]
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
        </dl>
      )}
      <dl className="detail-fields">
        {[
          ["Kênh tiếp cận", a.recommendedChannel + " · " + a.channelReason],
          ["Kênh thay thế", a.alternativeChannel],
          ["Dữ kiện hỗ trợ", a.supportingEvidence?.join(" · ")],
          ["Giả định cần kiểm tra", a.assumptions?.join(" · ")],
          ["Hướng tư vấn", a.salesAngle],
          ["Lời mở đầu", a.openingScript],
          ["Cơ hội", a.strengths.join(" · ")],
          ["Rào cản", a.barriers.join(" · ")],
          ["Câu hỏi xác minh", a.qualificationQuestions.join(" · ")],
          ["Hướng voucher hoặc combo", a.suggestedOfferDirection],
          ["Hành động tiếp theo", a.nextAction],
          ["Thông tin còn thiếu", a.missingInformation.join(" · ")],
        ]
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
    </div>
  );
}
