"use client";
import { useState } from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
export function CopyPhone({ phone }: { phone: string }) {
  const [notice, setNotice] = useState<{ ok: boolean; text: string }>();
  return (
    <>
      <Button
        variant="outline"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(phone);
            setNotice({ ok: true, text: "Đã sao chép số điện thoại." });
          } catch {
            setNotice({
              ok: false,
              text: "Không thể sao chép. Hãy chọn và sao chép số điện thoại bên dưới.",
            });
          }
        }}
      >
        <Copy size={16} aria-hidden /> Sao chép số
      </Button>
      {notice && (
        <div
          className="pilot-toast"
          role={notice.ok ? "status" : "alert"}
          data-error={!notice.ok}
        >
          {notice.text}
        </div>
      )}
    </>
  );
}
