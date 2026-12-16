import { Popover, PopoverSurface, PopoverTrigger, Button, Dropdown, Option, Switch, makeStyles, tokens, Badge } from "@fluentui/react-components";
import { Dismiss16Regular, Filter16Regular } from "@fluentui/react-icons";
import { useMemo } from "react";
import { useTopics } from "../data/loaders";
import { useCityFacts, useDailyFacts } from "../data/cube";
import { RANGES, useFilters } from "../data/filters";

const useStyles = makeStyles({
  bar: { display: "flex", gap: tokens.spacingHorizontalS, alignItems: "center", flexWrap: "wrap", flexGrow: 1 },
  dd: { minWidth: "132px", maxWidth: "230px" },
});

/** Global filter bar (in the app header). Values live in the URL so links reproduce the view. */
export function FilterBar() {
  const s = useStyles();
  const { filters, set, setCustom, clear, activeCount, rangeLabel } = useFilters();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const daily = useDailyFacts();
  const city = useCityFacts();
  const topics = useTopics();

  const options = useMemo(() => {
    const uniq = (xs: (string | undefined)[]) => [...new Set(xs.filter(Boolean) as string[])].sort();
    return {
      channels: uniq((daily.data ?? []).map((r) => r.channel)),
      cities: uniq((city.data ?? []).map((r) => r.city)),
      types: uniq((daily.data ?? []).map((r) => r.customerType)),
      topics: [...(topics.data?.values() ?? [])].filter((t) => !t.parentId).sort((a, b) => a.name.localeCompare(b.name)),
    };
  }, [daily.data, city.data, topics.data]);

  const multi = (key: string, label: string, selected: string[], items: { value: string; text: string }[]) => (
    <Dropdown
      className={s.dd}
      size="small"
      aria-label={label}
      multiselect
      placeholder={label}
      value={selected.length ? (selected.length === 1 ? items.find((i) => i.value === selected[0])?.text ?? selected[0] : `${label}: ${selected.length}`) : ""}
      selectedOptions={selected}
      onOptionSelect={(_, d) => set(key, d.selectedOptions)}
    >
      {items.map((i) => (
        <Option key={i.value} value={i.value}>{i.text}</Option>
      ))}
    </Dropdown>
  );

  return (
    <div className={s.bar}>

      <Dropdown
        size="small"
        className={s.dd}
        aria-label="Date range"
        value={rangeLabel}
        selectedOptions={[filters.rangeKey]}
        onOptionSelect={(_, d) => (d.optionValue === "custom" ? setCustom(iso(filters.period.from), iso(new Date(filters.period.to.getTime() - 86_400_000))) : set("range", d.optionValue))}
      >
        {RANGES.map((r) => <Option key={r.key} value={r.key}>{r.label}</Option>)}
        <Option value="custom">Custom range…</Option>
      </Dropdown>
      {filters.rangeKey === "custom" && (
        <>
          <input type="date" aria-label="From" value={iso(filters.period.from)} onChange={(e) => e.target.value && setCustom(e.target.value, iso(new Date(filters.period.to.getTime() - 86_400_000)))} />
          <input type="date" aria-label="To" value={iso(new Date(filters.period.to.getTime() - 86_400_000))} onChange={(e) => e.target.value && setCustom(iso(filters.period.from), e.target.value)} />
        </>
      )}
      <Popover positioning="below-start" trapFocus>
        <PopoverTrigger disableButtonEnhancement>
          <Button icon={<Filter16Regular />}>Filters{activeCount ? ` (${activeCount})` : ""}</Button>
        </PopoverTrigger>
        <PopoverSurface style={{display:"grid", gap:12, width:230}}>
          <strong>Filter conversations</strong>
      {multi("topic", "Topics", filters.topics, options.topics.map((t) => ({ value: t.id, text: t.name })))}
      {multi("channel", "Channels", filters.channels, options.channels.map((c) => ({ value: c, text: c })))}
      {multi("city", "Locations", filters.cities, options.cities.map((c) => ({ value: c, text: c })))}
      {multi("ctype", "Customer type", filters.customerTypes, options.types.map((c) => ({ value: c, text: c })))}
      <Dropdown aria-label="Sentiment" size="small" className={s.dd} placeholder="Sentiment" value={filters.sentiment ? filters.sentiment[0].toUpperCase() + filters.sentiment.slice(1) : ""} selectedOptions={filters.sentiment ? [filters.sentiment] : []} onOptionSelect={(_, d) => set("sentiment", d.optionValue === "any" ? undefined : d.optionValue)}>
        <Option value="any">Any sentiment</Option>
        <Option value="negative">Negative</Option>
        <Option value="neutral">Neutral</Option>
        <Option value="positive">Positive</Option>
      </Dropdown>
      <Switch label="Repeat only" checked={filters.repeatOnly} onChange={(_, d) => set("repeat", d.checked ? "1" : undefined)} />
      {activeCount > 0 && (
        <Button size="small" appearance="subtle" icon={<Dismiss16Regular />} onClick={clear}>
          Clear <Badge size="small" appearance="tint" style={{ marginLeft: 4 }}>{activeCount}</Badge>
        </Button>
      )}
        </PopoverSurface>
      </Popover>
    </div>
  );
}
