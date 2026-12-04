import { Star } from "lucide-react";
import type { Merchant } from "./catalog";
import { priorityBand } from "./scoring";

export const visibleScore = (value?: number | null) =>
  value == null ? "—" : String(Math.round(value));

export function MerchantScore({
  value,
  ranked = true,
}: {
  value?: number | null;
  ranked?: boolean;
}) {
  if (value == null)
    return (
      <span className="score-missing" aria-label="Chưa đủ dữ liệu">
        —
      </span>
    );
  return (
    <span
      className="score-meter"
      data-tier={ranked ? priorityBand(value) : "unknown"}
    >
      <span>
        {visibleScore(value)}
        <small>/100</small>
      </span>
      <progress
        value={value}
        max={100}
        aria-label={visibleScore(value) + " trên 100"}
      />
    </span>
  );
}

export function MerchantPriority({ merchant }: { merchant: Merchant }) {
  const score = merchant.assessment;
  return (
    <span className="priority-stack">
      <span
        className="priority-chip"
        data-tier={
          merchant.scoreRestricted ? "P5" : (score?.priorityLevel ?? "unknown")
        }
      >
        {merchant.scoreRestricted
          ? "Dừng tiếp cận"
          : (score?.priorityLevel ?? "Chờ xác minh")}
      </span>
      {!merchant.scoreRestricted && (
        <small>{score?.source === "hybrid" ? "Hybrid AI" : "Sơ bộ"}</small>
      )}
    </span>
  );
}

export function MerchantRating({ merchant }: { merchant: Merchant }) {
  const { rating, reviews } = merchant.axio ?? {};
  return (
    <span className="merchant-rating">
      {rating == null ? (
        <span>Chưa có điểm</span>
      ) : (
        <strong>
          <Star size={14} aria-hidden />
          {rating.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}
        </strong>
      )}
      {reviews != null && <small>{reviews.toLocaleString("vi-VN")} lượt</small>}
    </span>
  );
}

export function MerchantLocation({ merchant }: { merchant: Merchant }) {
  const area =
    merchant.geography?.legacyDistrict ??
    merchant.geography?.district ??
    merchant.area;
  return (
    <span className="merchant-location">
      <span>{area || "Chưa rõ khu vực"}</span>
      {merchant.geography?.street && <small>{merchant.geography.street}</small>}
    </span>
  );
}

export function MerchantScoreGrid({ merchant }: { merchant: Merchant }) {
  const score = merchant.assessment;
  const values = [
    ["Phù hợp SOLASO", score?.businessFitScore],
    ["Gặp chủ/QL", score?.contactabilityScore],
    ["Tiềm năng ký", score?.signingPotentialScore],
  ] as const;
  return (
    <dl className="merchant-score-grid">
      {values.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>
            <MerchantScore
              value={value}
              ranked={
                score?.source === "hybrid" && score.confidenceLevel !== "Thấp"
              }
            />
          </dd>
        </div>
      ))}
    </dl>
  );
}
