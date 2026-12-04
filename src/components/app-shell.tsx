"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeProvider } from "next-themes";
import {
  LayoutDashboard,
  Store,
  Settings,
  Database,
  Upload,
  BriefcaseBusiness,
} from "lucide-react";
import type { ReactNode } from "react";

const pages = [
  { href: "/", label: "Tổng quan", icon: LayoutDashboard },
  { href: "/merchants", label: "Database", icon: Store },
  { href: "/imports", label: "Nhập dữ liệu", icon: Upload },
  { href: "/settings", label: "Cài đặt", icon: Settings },
] as const;

function Navigation({ mobile = false }: { mobile?: boolean }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label={mobile ? "Điều hướng di động" : "Điều hướng chính"}
      className={mobile ? "mobile-nav" : "desktop-nav"}
    >
      {pages.map(({ href, label, icon: Icon }) => (
        <Link
          href={href}
          key={href}
          aria-current={
            pathname === href ||
            (href !== "/" && pathname.startsWith(href + "/"))
              ? "page"
              : undefined
          }
        >
          <Icon size={19} aria-hidden /> {label}
        </Link>
      ))}
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const active = pages.find(
    (page) =>
      page.href === pathname ||
      (page.href !== "/" && pathname.startsWith(page.href + "/")),
  );
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-card focus:p-3"
      >
        Đến nội dung chính
      </a>
      <div
        className={
          "shell" +
          (pathname.startsWith("/merchants/") ? " shell-merchant-detail" : "")
        }
      >
        <aside className="sidebar">
          <Link href="/" className="brand">
            <span className="brand-icon">
              <Store size={21} aria-hidden />
            </span>
            <span>
              Merchant Intelligence<small>SOLASO · Công cụ BD</small>
            </span>
          </Link>
          <Navigation />
          <div className="sidebar-footer">
            <BriefcaseBusiness size={17} aria-hidden />
            <span>Công cụ BD cá nhân</span>
          </div>
        </aside>
        <div className="workspace">
          <header className="topbar">
            <nav aria-label="Vị trí hiện tại" className="breadcrumb">
              <Link href="/">Merchant Intelligence</Link>
              {active && (
                <>
                  <span aria-hidden>/</span>
                  <span>{active.label}</span>
                </>
              )}
            </nav>
            <span className="mode">
              <Database size={15} aria-hidden />
              Atlas
            </span>
          </header>
          <main id="main" className="content">
            {children}
          </main>
        </div>
        <Navigation mobile />
      </div>
    </ThemeProvider>
  );
}
