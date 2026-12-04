import type { Merchant } from "./catalog";
import {
  businessModels,
  decisionRoles,
  decisionStages,
  decisionFactorLabels,
} from "./decision-access";
import { confidenceLabels, contactNames } from "./scoring";

const obstructionLabels = {
  timing: "Thời điểm",
  "unclear-value": "Giá trị hợp tác chưa rõ",
  capacity: "Năng lực triển khai",
  policy: "Chính sách",
} as const;
const contactStatus = {
  verified: "Đã xác minh hoạt động",
  recorded: "Có dữ liệu hợp lệ · Chưa xác minh hoạt động",
  invalid: "Sai định dạng hoặc chưa đủ địa chỉ",
  missing: "Chưa có dữ liệu",
  "same-contact": "Cùng đầu mối điện thoại, chỉ tính một lần",
} as const;
const format = (value?: number | null) =>
  value == null ? "Chưa đủ dữ liệu" : Math.round(value) + "/100";
const evidenceLabels = {
  positive: "Ủng hộ",
  negative: "Bất lợi",
  unknown: "Chưa xác minh",
} as const;
const freshness = {
  recent: "Xác minh trong 90 ngày",
  stale: "Xác minh đã quá 90 ngày",
  unknown: "Chưa có ngày xác minh",
} as const;
const decision = {
  verified: "Đã xác minh",
  unavailable: "Đã xác minh chưa tiếp cận được",
  unknown: "Chưa xác minh",
} as const;
const outcomes = {
  reached: "Đã liên hệ được",
  "no-response": "Chưa phản hồi",
  declined: "Từ chối tiếp tục liên hệ",
} as const;

export function ScoreDetails({ score }: { score: Partial<Merchant> }) {
  if (!score.scoringVersion) return <p>Chưa đủ dữ liệu chấm điểm.</p>;
  const assessment = score.assessment;
  const rangeText = (range?: { low: number; high: number } | null) =>
    range
      ? Math.round(range.low) + "–" + Math.round(range.high) + "/100"
      : "Chưa đủ dữ liệu";
  return (
    <>
      {assessment && (
        <>
          <h3>
            {assessment.source === "hybrid"
              ? "Đánh giá Hybrid AI"
              : "Đánh giá sơ bộ từ Axio"}
          </h3>
          <dl className="detail-fields">
            <div>
              <dt>Độ phù hợp SOLASO</dt>
              <dd>{format(assessment.businessFitScore)}</dd>
            </div>
            <div>
              <dt>Tiếp cận người quyết định</dt>
              <dd>
                {format(assessment.contactabilityScore)} ·{" "}
                {rangeText(assessment.contactabilityRange)}
              </dd>
            </div>
            <div>
              <dt>Tiềm năng ký kết</dt>
              <dd>
                {format(assessment.signingPotentialScore)} ·{" "}
                {rangeText(assessment.signingPotentialRange)}
              </dd>
            </div>
            <div>
              <dt>Độ tin cậy đánh giá</dt>
              <dd>{assessment.confidenceLevel}</dd>
            </div>
            <div>
              <dt>Độ ưu tiên</dt>
              <dd>
                {score.scoreRestricted
                  ? "Dừng tiếp cận"
                  : (assessment.priorityLevel ?? "Chờ xác minh")}
              </dd>
            </div>
          </dl>
          <p>
            Khoảng điểm thể hiện mức bất định của đánh giá và chưa được hiệu
            chỉnh theo kết quả thực tế.
          </p>
        </>
      )}
      <h3>Điểm và bằng chứng đã ghi nhận</h3>
      <dl className="detail-fields">
        <div>
          <dt>Độ phù hợp SOLASO</dt>
          <dd>{format(score.businessFitScore)}</dd>
        </div>
        <div>
          <dt>Khoảng bất định của điểm phù hợp</dt>
          <dd>
            {score.fitUpperBound === undefined
              ? "—"
              : Math.round(score.businessFitScore ?? 0) +
                "–" +
                Math.round(score.fitUpperBound) +
                "/100"}
          </dd>
        </div>
        <div>
          <dt>Tiếp cận người quyết định</dt>
          <dd>{format(score.decisionMakerAccessibilityScore)}</dd>
        </div>
        <div>
          <dt>Bằng chứng về người quyết định</dt>
          <dd>
            {score.decisionEvidenceCompleteness ?? 0}% ·{" "}
            {decisionStages[score.decisionStage ?? "unverified"]}
          </dd>
        </div>
        <div>
          <dt>Dữ liệu liên hệ</dt>
          <dd>{format(score.contactDataScore)}</dd>
        </div>
        <div>
          <dt>Độ ưu tiên theo bằng chứng xác minh</dt>
          <dd>
            {score.priorityLevel ??
              (score.scoreRestricted ? "Dừng tiếp cận" : "Chờ xác minh")}
          </dd>
        </div>
        <div>
          <dt>Độ đầy đủ dữ liệu</dt>
          <dd>
            {score.dataCompleteness ?? 0}% ·{" "}
            {confidenceLabels[score.dataConfidence ?? "insufficient"]}
          </dd>
        </div>
      </dl>
      {score.scoreRestricted && (
        <p role="status">Hồ sơ đang hạn chế tiếp cận.</p>
      )}
      {score.priorityLevel === "P2" && (score.priorityScore ?? 0) >= 85 && (
        <p>Cần thêm bằng chứng trước khi xếp P1.</p>
      )}
      {score.decisionProfile?.scope === "head-office" &&
        !score.scoreRestricted && <p>Đã xác minh cần làm việc qua trụ sở.</p>}
      {score.decisionProfile &&
        score.decisionProfile.businessModel !== "unknown" && (
          <p>
            Loại hình đã xác minh:{" "}
            {businessModels[score.decisionProfile.businessModel]}.
          </p>
        )}
      <details>
        <summary>Bằng chứng tiếp cận người quyết định</summary>
        <ul className="history-list">
          {score.decisionFactors?.map((factor) => (
            <li key={factor.key}>
              <strong>
                {decisionFactorLabels[factor.key]} ·{" "}
                {factor.points === null
                  ? "Chưa xác minh"
                  : factor.points + "/" + factor.weight}
              </strong>
              <span>
                {factor.evidence === "yes"
                  ? "Đã xác minh có"
                  : factor.evidence === "no"
                    ? "Đã xác minh không"
                    : "Thiếu bằng chứng"}
              </span>
            </li>
          ))}
        </ul>
      </details>
      <details>
        <summary>Yếu tố chấm điểm</summary>
        <ul className="history-list">
          {score.scoreFactors?.map(
            ({ key, label, points, weight, evidence, state }) => (
              <li key={key}>
                <strong>
                  {label} ·{" "}
                  {points === null ? "Chưa biết" : points + "/" + weight}
                </strong>
                <span>
                  {evidenceLabels[state]} · {evidence}
                </span>
              </li>
            ),
          )}
          {score.scoreObjections?.map(({ key, points }) => (
            <li key={key}>
              <strong>
                {obstructionLabels[key]}
                {points > 0
                  ? " · −" + points + " điểm ưu tiên"
                  : " · đã tính trong tiêu chí chính sách"}
              </strong>
              <span>Rào cản đã xác minh</span>
            </li>
          ))}
        </ul>
      </details>
      <details>
        <summary>Dữ liệu kênh tiếp cận</summary>
        {score.contactReadiness && (
          <dl className="detail-fields">
            <div>
              <dt>Độ mới dữ liệu liên hệ</dt>
              <dd>{freshness[score.contactReadiness.freshness]}</dd>
            </div>
            <div>
              <dt>Người quyết định</dt>
              <dd>
                {decision[score.contactReadiness.decisionMaker]}
                {score.decisionProfile &&
                score.decisionProfile.role !== "unknown"
                  ? " · " + decisionRoles[score.decisionProfile.role]
                  : ""}
              </dd>
            </div>
            <div>
              <dt>Lịch sử tiếp cận</dt>
              <dd>
                {score.contactReadiness.attempts
                  ? score.contactReadiness.attempts + " lượt ghi nhận"
                  : "Chưa có lượt ghi nhận"}
              </dd>
            </div>
            <div>
              <dt>Kết quả gần nhất</dt>
              <dd>
                {score.contactReadiness.outcome
                  ? outcomes[score.contactReadiness.outcome]
                  : "Chưa có kết quả đã xác minh"}
              </dd>
            </div>
          </dl>
        )}
        <ul className="history-list">
          {score.contactFactors?.map(({ key, points, weight, status }) => (
            <li key={key}>
              <strong>
                {contactNames[key]} · {points}/{weight}
              </strong>
              <span>{contactStatus[status]}</span>
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}
