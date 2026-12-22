"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/eye-api";

const NAV = [
  { href: "/", label: "Discover", icon: "◧" },
  ...(process.env.NEXT_PUBLIC_OPERATIONS==="off"?[]:[{href:"/operations",label:"Operations",icon:"◎"}]),
  { href: "/cases", label: "Cases", icon: "▤" },
  { href: "/search", label: "Workspace search", icon: "⌕" },
  { href: "/about", label: "About", icon: "ⓘ" },
];

export default function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [online, setOnline] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function ping() {
      try {
        await api.health();
        if (!cancelled) setOnline(true);
      } catch {
        if (!cancelled) setOnline(false);
      }
    }

    void ping();
    const timer = window.setInterval(ping, 15000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  function isActive(href: string) {
    return href === "/" ? pathname === "/" : pathname.startsWith(href);
  }

  return (
    <div className={pathname==="/operations"?"app ops-app":"app"}>
      <aside className="sidebar">
        <Link href="/" className="brand">
          <span className="brand-mark">◉</span>
          <span>
            <strong>EYE OSINT</strong>
            <small>Open Intelligence</small>
          </span>
        </Link>

        <nav className="nav" aria-label="Main">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={isActive(item.href) ? "nav-link active" : "nav-link"}
            >
              <span className="nav-icon">{item.icon}</span>
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="api-status">
          <span
            className={`dot ${online === null ? "" : online ? "ok" : "bad"}`}
          />
          {online === null
            ? "Checking API…"
            : online
              ? "API online"
              : "API offline"}
        </div>
      </aside>

      <main className="content">
        {children}
        <footer className="project-credit"><a className="link" href="https://github.com/thegreatkashif">Made by thegreatkashif</a></footer>
      </main>
    </div>
  );
}
