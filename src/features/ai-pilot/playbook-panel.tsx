"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { Playbook } from "./playbook";

export function PlaybookPanel({
  id,
  recommended = false,
}: {
  id: string;
  recommended?: boolean;
}) {
  const [template, setTemplate] = useState<Playbook>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function load() {
    if (template) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/merchant-analyst", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "playbook", id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setTemplate(data.template);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Chưa tải được mẫu BD.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="merchant-accordion" aria-label="Smart BD Playbook">
      {recommended && (
        <p role="status">
          Hãy dùng mẫu BD nếu chưa thể gọi AI. Điểm sơ bộ và kết quả đã lưu vẫn
          xem được.
        </p>
      )}
      {!template && (
        <Button variant="outline" disabled={busy} onClick={() => void load()}>
          {busy ? "Đang mở mẫu…" : "Dùng mẫu BD"}
        </Button>
      )}
      {error && <p role="alert">{error}</p>}
      {template && (
        <>
          <h3>Smart BD Playbook</h3>
          <p>Gợi ý theo mẫu · BD xác minh tại cửa hàng</p>
          <dl className="brief-sections">
            {[
              ["Tiếp cận", template.channel],
              ["Rào cản cần kiểm tra", template.barrier],
              ["Hướng tư vấn", template.angle],
              ["Lời mở đầu", template.opening],
              ["Chốt bước tiếp theo", template.closing],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  );
}
