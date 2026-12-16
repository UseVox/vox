import { Button } from "@fluentui/react-components";
import { Headset24Regular, Money24Regular, Box24Regular, Megaphone24Regular, Navigation24Regular, Sparkle20Filled, Dismiss24Regular } from "@fluentui/react-icons";
import { useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import { NAV_ITEMS } from "../navigation/routes";
import { ShareLinkButton } from "../navigation/ShareLinkButton";
import { FilterBar } from "../components/FilterBar";
import { reportLink } from "../navigation/reportLink";

const groups = [
  ["Workspace", "/", "/overview", "/brief", "/priorities", "/actions", "/live", "/conversations"],
  ["Analysis", "/topics", "/customers", "/friction", "/trends"],
  ["Teams", "/repeat", "/lenses?lens=product", "/lenses?lens=sales", "/lenses?lens=marketing"],
  ["Settings", "/admin"],
];

export function AppShell() {
  const [open, toggle] = useState(false);
  const { pathname, search } = useLocation();
  const lens = new URLSearchParams(search).get("lens") || "product";
  const link = (path: string) => path === "/" ? "/" : reportLink(path, search);
  return (
    <div className="workspace" data-open={open} onKeyDown={e => e.key === "Escape" && toggle(false)}>
      <div className="brand">
        <svg width="35" height="35" viewBox="0 0 36 36" aria-hidden>
          <rect width="36" height="36" rx="11" fill="#6045ef"/>
          <path d="M7 16v4m5-10v16m6-20v24m6-18v12m5-8v4" stroke="white" strokeWidth="2.8" strokeLinecap="round"/>
        </svg>Vox
      </div>
      <header className="toolbar">
        <Button className="mobile-menu" appearance="subtle" aria-label="Navigation" aria-expanded={open} icon={open ? <Dismiss24Regular/> : <Navigation24Regular/>} onClick={() => toggle(!open)}/>
        {pathname === "/" ? <strong style={{flexGrow:1}}>Customer intelligence</strong> : pathname === "/actions" || pathname.startsWith("/admin")
          ? <strong style={{flexGrow:1}}>Vox · {pathname==="/actions"?"Task management":"Administration"}</strong>
          : <FilterBar />}
        <div className="share"><ShareLinkButton /></div>
        <NavLink className="ask" to={link("/ask")}><Sparkle20Filled/> Ask Vox</NavLink>
      </header>
      {open && <button className="scrim" aria-label="Close navigation" onClick={() => toggle(false)}/>}
      <nav className="rail" aria-label="Vox">
        {groups.map(([name, ...paths]) => <section key={name}>
          <h2>{name}</h2>
          {paths.map(path => {
            const [route, team] = path.split("?lens=");
            const { icon, label } = NAV_ITEMS.find(i => i.path === route)!;
            const Icon = route === "/repeat" ? Headset24Regular : team === "sales" ? Money24Regular : team === "product" ? Box24Regular : team ? Megaphone24Regular : icon;
            const current = team ? pathname === route && team === lens : pathname === route || pathname.startsWith(route + "/");
            return <NavLink key={path} className={current ? "selected" : ""} to={link(path)} onClick={() => toggle(false)}>
              <Icon/>{route === "/repeat" ? "Service & effort" : team ? team[0].toUpperCase() + team.slice(1) : label}
            </NavLink>;
          })}
        </section>)}
      </nav>
      <main key={pathname}>{import.meta.env.MODE === "demo" && <div className="demo"><span>Sample data · Simulated AI</span><a href="https://usevox.io/guide/" target="_blank" rel="noopener">User guide ↗</a><button title="Discard changes and start over" onClick={() => { window.location.hash = "/"; window.location.reload() }}>Reset demo</button></div>}<Outlet /></main>
    </div>
  );
}
