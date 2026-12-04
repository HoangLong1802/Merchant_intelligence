"use client";

import { useState } from "react";
import { Clipboard, MapPin, MessageCircle, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { briefFor, type Result } from "@/features/ai-pilot/analyst";
import { briefSections } from "@/features/ai-pilot/brief";
import { normalizePhone, safeLink } from "../import/axio";
import type { Merchant } from "./catalog";
import { mapsHref } from "./geography";

function ActionLink({
  href,
  label,
  icon: Icon,
  external,
}: {
  href?: string;
  label: string;
  icon: typeof Phone;
  external?: boolean;
}) {
  return href ? (
    <Button variant="outline" asChild>
      <a
        href={href}
        target={external ? "_blank" : undefined}
        rel={external ? "noopener noreferrer" : undefined}
      >
        <Icon size={17} aria-hidden />
        {label}
      </a>
    </Button>
  ) : (
    <Button variant="outline" disabled title={"Chưa có dữ liệu " + label}>
      <Icon size={17} aria-hidden />
      {label}
    </Button>
  );
}

export function MerchantActions({
  merchant,
  analysis,
  profile = false,
}: {
  merchant: Merchant;
  analysis?: Result | null;
  profile?: boolean;
}) {
  const [notice, setNotice] = useState("");
  const contact = merchant.axio;
  const phone =
    normalizePhone(contact?.phone ?? "") ||
    normalizePhone(contact?.hotline ?? "");
  const zalo = contact?.zalo ? safeLink(contact.zalo, "zalo") : undefined;
  const map = mapsHref(merchant.geography, contact);
  const brief =
    analysis && !merchant.scoreRestricted ? briefFor(analysis) : null;
  async function copy(full: boolean) {
    if (!brief) return;
    const text = full
      ? [
          "BD Quick Brief · " + merchant.name,
          brief.quickSummary,
          ...briefSections.flatMap(([label, key]) => {
            const value = brief[key];
            return value.length
              ? [
                  label,
                  typeof value === "string"
                    ? value
                    : value.map((item) => "• " + item).join("\n"),
                ]
              : [];
          }),
          ...(analysis?.assumptions?.length
            ? ["Giả định cần xác minh", ...analysis.assumptions]
            : []),
        ]
          .filter(Boolean)
          .join("\n\n")
      : brief.openingScript;
    try {
      await navigator.clipboard.writeText(text);
      setNotice(
        full ? "Đã sao chép toàn bộ Quick Brief." : "Đã sao chép lời tư vấn.",
      );
    } catch {
      setNotice("Chưa thể truy cập bộ nhớ tạm.");
    }
  }
  return (
    <div
      className={
        "merchant-quick-actions" + (profile ? " merchant-profile-actions" : "")
      }
      aria-label="Thao tác nhanh"
    >
      <div className="merchant-action-grid">
        <ActionLink
          href={phone && !merchant.scoreRestricted ? "tel:" + phone : undefined}
          label="Gọi điện"
          icon={Phone}
        />
        <ActionLink
          href={!merchant.scoreRestricted ? zalo : undefined}
          label="Zalo"
          icon={MessageCircle}
          external
        />
        <ActionLink href={map} label="Google Maps" icon={MapPin} external />
        <Button
          variant="outline"
          aria-label="Sao chép nội dung tư vấn"
          disabled={!brief?.openingScript}
          onClick={() => void copy(false)}
        >
          <Clipboard size={17} aria-hidden /> Lời tư vấn
        </Button>
      </div>
      <div className="merchant-copy-line">
        <Button
          variant="outline"
          disabled={!brief}
          onClick={() => void copy(true)}
        >
          Sao chép toàn bộ Quick Brief
        </Button>
        {notice && <span role="status">{notice}</span>}
      </div>
    </div>
  );
}
