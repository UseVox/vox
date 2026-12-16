import { makeStyles, tokens } from "@fluentui/react-components";

export const useUi = makeStyles({
  page: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalL, maxWidth: "1480px", marginInline: "auto" },
  header: { display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: tokens.spacingHorizontalL, flexWrap: "wrap" },
  grid: { display: "grid", gap: tokens.spacingHorizontalL, gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))" },
  two: { display: "grid", gap: tokens.spacingHorizontalL, gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1fr)", "@media (max-width: 1100px)": { gridTemplateColumns: "1fr" } },
  halves: { display: "grid", gap: tokens.spacingHorizontalL, gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", "@media (max-width: 1100px)": { gridTemplateColumns: "1fr" } },
  card: { padding: tokens.spacingVerticalL, display: "flex", flexDirection: "column", gap: tokens.spacingVerticalS },
  kpiValue: { fontSize: "28px", fontWeight: tokens.fontWeightSemibold, lineHeight: "36px" },
  muted: { color: tokens.colorNeutralForeground3 },
  up: { color: tokens.colorPaletteRedForeground1 },
  down: { color: tokens.colorPaletteGreenForeground1 },
  table: { width: "100%", borderCollapse: "collapse", "& th": { textAlign: "left", color: tokens.colorNeutralForeground3, fontWeight: tokens.fontWeightRegular, padding: "6px 8px", borderBottom: `1px solid ${tokens.colorNeutralStroke2}` }, "& td": { padding: "8px", borderBottom: `1px solid ${tokens.colorNeutralStroke3}` }, "& tr[data-link]:hover td": { backgroundColor: tokens.colorNeutralBackground1Hover, cursor: "pointer" } },
  quote: { borderLeft: `3px solid ${tokens.colorBrandStroke1}`, paddingLeft: tokens.spacingHorizontalS, fontStyle: "italic", color: tokens.colorNeutralForeground2 },
});

export const fmtPct = (x: number, digits = 0) => `${(x * 100).toFixed(digits)}%`;
export const fmtSigned = (x: number | undefined) => (x === undefined ? "–" : `${x > 0 ? "+" : ""}${Math.round(x * 100)}%`);
export const fmtNum = (x: number) => x.toLocaleString();
export const fmtSentiment = (x: number | undefined) => (x === undefined ? "–" : x.toFixed(2));
export const fmtDate = (d: Date) => d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
export const fmtDateTime = (d: Date) => d.toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
