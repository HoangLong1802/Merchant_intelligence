"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AnalystResult,
  type AnalysisView,
} from "@/features/ai-pilot/analyst-panel";
import { DecisionEditor } from "./decision-editor";
import { ScoreDetails } from "./score-details";
import {
  MerchantRating,
  MerchantPriority,
  MerchantScoreGrid,
} from "./merchant-summary";
import { MerchantActions } from "./merchant-actions";
import { PlaybookPanel } from "@/features/ai-pilot/playbook-panel";
import { QuickBrief } from "@/features/ai-pilot/quick-brief";
import type { Merchant } from "./catalog";

export function MerchantDrawer({
  merchant,
  result,
  busy,
  aiEnabled,
  onAnalyze,
  onClose,
  notice,
  quota,
}: {
  merchant: Merchant;
  result?: AnalysisView;
  busy: boolean;
  aiEnabled: boolean;
  onAnalyze: (force?: boolean) => void;
  onClose: () => void;
  notice: string;
  quota?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [stored, setStored] = useState<AnalysisView | null>();
  const [error, setError] = useState("");
  const id = merchant.id;
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
      node.close();
    };
  }, []);
  useEffect(() => {
    if (result || !merchant.aiAt) return;
    const abort = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/merchant-analyst", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "latest", id }),
          signal: abort.signal,
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        if (!abort.signal.aborted) setStored(data.result);
      } catch {
        if (!abort.signal.aborted) setError("Chưa tải được kết quả đã lưu.");
      }
    })();
    return () => abort.abort();
  }, [id, merchant.aiAt, result]);
  const analysis = result ?? stored;
  return (
    <dialog
      ref={dialog}
      className="merchant-drawer"
      aria-labelledby="drawer-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="drawer-frame">
        <div className="drawer-content">
          <header>
            <div>
              <h2 id="drawer-title">{merchant.name}</h2>
              <p>{merchant.category}</p>
            </div>
            <Button
              variant="outline"
              type="button"
              aria-label="Đóng chi tiết"
              onClick={onClose}
            >
              <X size={18} aria-hidden />
            </Button>
          </header>
          <p>
            {merchant.geography?.originalAddress ??
              merchant.axio?.address ??
              "Chưa có địa chỉ"}
          </p>
          <div className="drawer-meta">
            <MerchantRating merchant={merchant} />
            <MerchantPriority merchant={merchant} />
          </div>
          <MerchantScoreGrid merchant={merchant} />
          <div className="catalog-actions">
            <Button
              type="button"
              disabled={busy || !aiEnabled || merchant.scoreRestricted}
              onClick={() => onAnalyze()}
            >
              {busy ? "Đang xử lý…" : "Phân tích AI"}
            </Button>
            {analysis && !merchant.scoreRestricted && (
              <Button
                type="button"
                variant="outline"
                disabled={busy || !aiEnabled}
                onClick={() => onAnalyze(true)}
              >
                Phân tích lại
              </Button>
            )}
            <Link href={"/merchants/" + id} className="merchant-link">
              Xem hồ sơ đầy đủ
            </Link>
          </div>
          <section className="drawer-brief">
            {analysis && !analysis.hybridCurrent && <p>Kết quả đã lưu thuộc dữ liệu hoặc cấu hình trước đó.</p>}
            <h3>BD Quick Brief</h3>
            {notice && <p role="status">{notice}</p>}
            {busy && <p role="status">Đang tạo Quick Brief…</p>}
            {error && !analysis && <p role="alert">{error}</p>}
            {merchant.scoreRestricted ? (
              <p>Hồ sơ đang hạn chế tiếp cận.</p>
            ) : analysis ? (
              <QuickBrief
                analysis={analysis.analysisResult}
                saved={!analysis.analysisResult.quickBrief}
              />
            ) : (
              !error &&
              !busy && (
                <p>
                  {merchant.aiAt && stored === undefined
                    ? "Đang tải Quick Brief đã lưu…"
                    : "Chưa có Quick Brief. Bạn có thể bắt đầu phân tích AI."}
                </p>
              )
            )}
          </section>
          {!merchant.scoreRestricted && (
            <PlaybookPanel id={id} recommended={quota} />
          )}
          <details className="merchant-accordion">
            <summary>Phân tích chuyên sâu và bằng chứng</summary>
            <ScoreDetails score={merchant} />
            <DecisionEditor
              id={id}
              initial={merchant.decisionProfile}
              revision={merchant.decisionRevision}
            />
            {analysis && !merchant.scoreRestricted && (
              <AnalystResult result={analysis} cached={!result} />
            )}
          </details>
        </div>
        <MerchantActions
          merchant={merchant}
          analysis={analysis?.analysisResult}
        />
      </div>
    </dialog>
  );
}
