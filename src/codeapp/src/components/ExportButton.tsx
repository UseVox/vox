import { Button } from "@fluentui/react-components";
import { ArrowDownload16Regular } from "@fluentui/react-icons";

/** Downloads rows as CSV (Excel-friendly UTF-8 with BOM). */
export function ExportButton({ filename, rows }: { filename: string; rows: Record<string, unknown>[] }) {
  const download = () => {
    if (!rows.length) return;
    const headers = Object.keys(rows[0]);
    const esc = (v: unknown) => {
      const raw = v === undefined || v === null ? "" : v instanceof Date ? v.toISOString() : String(v);
      const s = typeof v === "string" && /^\s*[=+@-]/.test(raw) ? "'"+raw : raw;
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = "﻿" + [headers.join(","), ...rows.map((r) => headers.map((h) => esc(r[h])).join(","))].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${filename}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  return <Button size="small" appearance="subtle" icon={<ArrowDownload16Regular />} onClick={download} disabled={!rows.length}>Export</Button>;
}
