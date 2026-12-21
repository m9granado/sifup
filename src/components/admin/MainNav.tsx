"use client";

import { usePermission } from "./AuthMode";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, Home, Trophy, Users, WalletCards, type LucideIcon } from "lucide-react";

type NavItem = {
  href: string;
  label: string;
  Icon: LucideIcon;
};

export function MainNav() {
  const canPlayers = usePermission("players");
  const canUsers = usePermission("users");
  const canPayments = usePermission("payments");
  const pathname = usePathname();

  const items: NavItem[] = [
    { href: "/dashboard", label: "Inicio", Icon: Home },
    { href: "/matches", label: "Partidos", Icon: CalendarDays },
    ...(canPlayers || canUsers ? [{ href: "/players", label: "Jugadores", Icon: Users }] : []),
    ...(canPayments ? [{ href: "/payments", label: "Pagos", Icon: WalletCards }] : []),
    { href: "/standings", label: "Ranking", Icon: Trophy },
  ];

  return (
    <nav className="main-nav" aria-label="Secciones">
      {items.map(({ href, label, Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link key={href} href={href} className={active ? "active" : undefined} aria-current={active ? "page" : undefined}>
            <span>
              <Icon size={18} aria-hidden="true" />
            </span>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
