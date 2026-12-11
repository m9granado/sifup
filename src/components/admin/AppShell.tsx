"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { LogIn, LogOut } from "lucide-react";
import { logoutAction } from "@/app/actions";
import { AuthModeProvider } from "./AuthMode";
import { MainNav } from "./MainNav";

export function AppShell({
  children,
  isAdmin,
  canPayments,
}: {
  children: React.ReactNode;
  isAdmin: boolean;
  canPayments: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const restoreFocus = useRef(true);
  useEffect(() => {
    if (!menuOpen) return;
    const sidebar = sidebarRef.current;
    const trigger = triggerRef.current;
    sidebar?.querySelector<HTMLButtonElement>(".sidebar-close")?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      // A native dialog in the top layer owns Escape and Tab while open.
      if (event.defaultPrevented || document.querySelector("dialog:modal")) return;
      if (event.key === "Escape") { event.preventDefault(); setMenuOpen(false); }
      else if (event.key === "Tab" && sidebar) {
        const controls = Array.from(sidebar.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'));
        const first = controls[0], last = controls[controls.length - 1];
        if (!first || !last) return;
        if (!sidebar.contains(document.activeElement)) { event.preventDefault(); (event.shiftKey ? last : first).focus(); }
        else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    const media = window.matchMedia("(max-width: 1180px)");
    const onResize = () => { if (!media.matches) { restoreFocus.current = false; setMenuOpen(false); } };
    document.addEventListener("keydown", onKeyDown);
    media.addEventListener("change", onResize);
    onResize();
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      media.removeEventListener("change", onResize);
      if (restoreFocus.current) trigger?.focus();
      restoreFocus.current = true;
    };
  }, [menuOpen]);
  return (
    <AuthModeProvider isAdmin={isAdmin}>
      <div className={`shell${menuOpen ? " menu-open" : ""}`}>
        <header className="mobile-header" inert={menuOpen}>
          <Link className="mobile-brand" href="/dashboard" aria-label="SIFUP">
            <Image src="/brand/sifup-logo-preferred.png" alt="SIFUP" width={1015} height={600} />
          </Link>
          <button ref={triggerRef} type="button" className="hamburger" aria-label="Abrir menú" aria-expanded={menuOpen} aria-controls="main-sidebar" onClick={() => setMenuOpen(true)}>
            <span></span>
          </button>
        </header>

        <div className="menu-scrim" aria-hidden="true" onClick={() => setMenuOpen(false)}></div>

        <aside id="main-sidebar" ref={sidebarRef} className="sidebar" aria-label="Menú principal" onClick={(event) => {
          const link = (event.target as HTMLElement).closest("a[href]");
          if (menuOpen && link && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0) {
            restoreFocus.current = false;
            setMenuOpen(false);
          }
        }}>
          <button type="button" className="sidebar-close" onClick={() => setMenuOpen(false)}>
            Cerrar
          </button>

          <Link className="brand" href="/dashboard" aria-label="SIFUP">
            <Image src="/brand/sifup-logo-preferred.png" alt="SIFUP" width={1015} height={600} />
          </Link>

          <MainNav isAdmin={isAdmin} canPayments={canPayments} />

          <div className="sidebar-auth">
            {isAdmin ? (
              <form action={logoutAction}>
                <button type="submit">
                  <LogOut size={16} />
                  Logout
                </button>
              </form>
            ) : (
              <Link href="/login">
                <LogIn size={16} />
                Admin
              </Link>
            )}
          </div>

        </aside>

        <main className="content" inert={menuOpen}>{children}</main>
      </div>
    </AuthModeProvider>
  );
}
