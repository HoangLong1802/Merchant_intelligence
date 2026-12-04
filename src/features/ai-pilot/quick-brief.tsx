import { briefFor, type Result } from "@/features/ai-pilot/analyst";
import { briefSections } from "@/features/ai-pilot/brief";

export function QuickBrief({
  analysis,
  saved,
}: {
  analysis: Result;
  saved?: boolean;
}) {
  const brief = briefFor(analysis);
  if (!brief) return null;
  return (
    <div className="quick-brief">
      <div className="brief-lead">
        <span>
          {saved
            ? "Tóm tắt từ phân tích đã lưu"
            : "Gợi ý AI · BD xác minh tại cửa hàng"}
        </span>
        {brief.quickSummary && <p>{brief.quickSummary}</p>}
      </div>
      <dl className="brief-sections">
        {briefSections.map(([label, key]) => {
          const value = brief[key];
          if (!value.length) return null;
          return (
            <div
              key={key}
              className={key === "openingScript" ? "brief-quote" : undefined}
            >
              <dt>{label}</dt>
              <dd>
                {typeof value === "string" ? (
                  value
                ) : key === "closingStrategy" ? (
                  <ol>
                    {value.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ol>
                ) : (
                  <ul>
                    {value.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      {!!analysis.assumptions?.length && (
        <details className="merchant-accordion">
          <summary>Giả định cần xác minh</summary>
          <ul>
            {analysis.assumptions.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        </details>
      )}
      {!!analysis.supportingEvidence?.length && (
        <details className="merchant-accordion">
          <summary>Dữ kiện hỗ trợ</summary>
          <ul>
            {analysis.supportingEvidence.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
