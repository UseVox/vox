import { useUi, fmtPct } from "./format";
import { Card, Spinner, Text, Title2, Body1, MessageBar, MessageBarBody } from "@fluentui/react-components";
import { ArrowUp16Filled, ArrowDown16Filled } from "@fluentui/react-icons";
import type { ReactNode } from "react";

export function PageHeader({ title, subtitle, children }: { title: ReactNode; subtitle?: string; children?: ReactNode }) {
  const s = useUi();
  return (
    <div className={s.header}>
      <div>
        <Title2 as="h1">{title}</Title2>
        {subtitle && <Body1 block className={s.muted}>{subtitle}</Body1>}
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>{children}</div>
    </div>
  );
}

/** Period selection moved to the global filter bar; kept as a no-op for compatibility. */
export function PeriodPicker() {
  return null;
}

export function Panel({ title, action, children }: { title?: string; action?: ReactNode; children: ReactNode }) {
  const s = useUi();
  return (
    <Card className={s.card}>
      {(title || action) && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>
          {title && <Text weight="semibold" size={400}>{title}</Text>}
          {action}
        </div>
      )}
      {children}
    </Card>
  );
}

/** KPI tile. `higherIsBad` colours increases red (e.g. volume, repeat rate). */
export function Kpi({ label, value, change, higherIsBad = true, hint }: { label: string; value: string; change?: number; higherIsBad?: boolean; hint?: string }) {
  const s = useUi();
  const bad = change !== undefined && (higherIsBad ? change > 0.005 : change < -0.005);
  const good = change !== undefined && (higherIsBad ? change < -0.005 : change > 0.005);
  return (
    <Card className={s.card}>
      <Text className={s.muted}>{label}</Text>
      <span className={s.kpiValue}>{value}</span>
      {change !== undefined && (
        <Text size={200} className={bad ? s.up : good ? s.down : s.muted}>
          {change > 0 ? <ArrowUp16Filled /> : change < 0 ? <ArrowDown16Filled /> : null} {fmtPct(Math.abs(change))} vs previous period
        </Text>
      )}
      {hint && <Text size={200} className={s.muted}>{hint}</Text>}
    </Card>
  );
}

export function Loading({ label = "Loading insights…" }: { label?: string }) {
  return <Spinner label={label} style={{ marginTop: 48 }} />;
}

export function ErrorNote({ error }: { error: unknown }) {
  return (
    <MessageBar intent="error">
      <MessageBarBody>{error instanceof Error ? error.message : String(error)}</MessageBarBody>
    </MessageBar>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  const s = useUi();
  return <Body1 className={s.muted}>{children}</Body1>;
}
