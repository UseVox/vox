import { useReportNavigate } from "../navigation/useReportNavigate";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Badge, Button, Card, Spinner, Text, Textarea, makeStyles, tokens, Link } from "@fluentui/react-components";
import { Send20Filled, Sparkle20Regular, Delete20Regular } from "@fluentui/react-icons";
import { ask, type AskResult } from "../data/ai";
import { filtersJson, useFilters } from "../data/filters";
import { PageHeader } from "../components/ui";
import { useUi } from "../components/format";

interface Turn {
  q: string;
  result?: AskResult;
  error?: string;
}

const SUGGESTIONS = [
  "What are customers most frustrated about right now?",
  "Why are repeat contacts happening, and what would reduce them?",
  "Which topics are growing fastest compared with last month?",
  "What are customers saying about our prices?",
  "Which locations are contacting us more than usual, and why?",
  "Summarise the main reasons customers threaten to cancel.",
];

const useStyles = makeStyles({
  wrap: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalL, maxWidth: "980px" },
  q: { alignSelf: "flex-end", backgroundColor: tokens.colorBrandBackground2, padding: "10px 14px", borderRadius: "14px 14px 2px 14px", maxWidth: "80%" },
  a: { padding: tokens.spacingVerticalL, display: "flex", flexDirection: "column", gap: tokens.spacingVerticalS, "& p": { margin: "4px 0" }, "& ul": { margin: "4px 0", paddingLeft: "20px" } },
  composer: { display: "flex", gap: tokens.spacingHorizontalS, alignItems: "flex-end", position: "sticky", bottom: 0, backgroundColor: tokens.colorNeutralBackground1, paddingBlock: tokens.spacingVerticalM },
  chips: { display: "flex", gap: tokens.spacingHorizontalS, flexWrap: "wrap" },
  cite: { fontSize: tokens.fontSizeBase200, display: "flex", flexDirection: "column", gap: "2px", borderTop: `1px solid ${tokens.colorNeutralStroke2}`, paddingTop: tokens.spacingVerticalS },
});

/** Ask Vox: plain-English questions over customer conversations, answered with citations. Respects the global filters and the user's Dataverse access. */
export function Ask() {
  const s = useStyles();
  const ui = useUi();
  const navigate = useReportNavigate();
  const { filters, rangeLabel, activeCount } = useFilters();
  const [params, setParams] = useSearchParams();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState(params.get("q") ?? "");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns]);

  const submit = async (question: string) => {
    const q = question.trim();
    if (!q || busy) return;
    if (params.has("q")) setParams(p=>{p.delete("q"); return p;},{replace:true});
    setInput("");
    setBusy(true);
    setTurns((t) => [...t, { q }]);
    try {
      const history = turns.filter((t) => t.result).map((t) => ({ q: t.q, a: t.result!.answer }));
      const result = await ask(q, filtersJson(filters), history);
      setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, result } : x)));
    } catch (e) {
      setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, error: e instanceof Error ? e.message : String(e) } : x)));
    } finally {
      setBusy(false);
    }
  };

  /** Turns [n] citations into links to the conversation. */
  const renderAnswer = (r: AskResult) => {
    const byN = new Map(r.citations.map((c) => [c.n, c]));
    const md = r.answer.replace(/\[(\d+)\]/g, (m, n) => (byN.has(Number(n)) ? `[[${n}]](#cite-${n})` : m));
    return (
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          img: () => null,
          a: ({ href, children }) => {
            const n = href?.startsWith("#cite-") ? Number(href.slice(6)) : undefined;
            const c = n ? byN.get(n) : undefined;
            if (c) return <Link title={c.title} onClick={() => navigate(`/conversations/${c.id}`)}>{children}</Link>;
            return <>{children}</>;
          },
        }}
      >
        {md}
      </ReactMarkdown>
    );
  };

  return (
    <div className={s.wrap}>
      <PageHeader
        title="Ask Vox"
        subtitle={import.meta.env.MODE==="demo" ? `Try a suggested question or ask about billing, renewals or product requests. Sample answers use your filters for the ${rangeLabel.toLowerCase()}.` : `Ask anything about what customers are telling you. Answers use ${rangeLabel.toLowerCase()}${activeCount ? ` and ${activeCount} active filter${activeCount > 1 ? "s" : ""}` : ""}, and only conversations you can access.`}
      >
        {turns.length > 0 && <Button appearance="subtle" icon={<Delete20Regular />} disabled={busy} onClick={() => setTurns([])}>New conversation</Button>}
      </PageHeader>

      {turns.length === 0 && (
        <>
          <Text weight="semibold">Try asking</Text>
          <div className={s.chips}>
            {SUGGESTIONS.map((q) => (
              <Button key={q} shape="circular" size="small" icon={<Sparkle20Regular />} onClick={() => submit(q)}>{q}</Button>
            ))}
          </div>
        </>
      )}

      {turns.map((t, i) => (
        <div key={i} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div className={s.q}><Text>{t.q}</Text></div>
          {!t.result && !t.error && <Spinner size="small" label="Reading the conversations…" labelPosition="after" />}
          {t.error && <Card className={s.a}><Text style={{ color: tokens.colorPaletteRedForeground1 }}>Sorry, I couldn't answer that: {t.error}</Text></Card>}
          {t.result && (
            <Card className={s.a}>
              {renderAnswer(t.result)}
              {t.result.citations.length > 0 && (
                <div className={s.cite}>
                  <Text size={200} weight="semibold">Sources</Text>
                  {t.result.citations.map((c) => (
                    <Link key={c.n} onClick={() => navigate(`/conversations/${c.id}`)}>
                      [{c.n}] {c.title} <span className={ui.muted}>· {c.channel} · {c.topic} · {c.date ? new Date(c.date).toLocaleDateString() : ""}</span>
                    </Link>
                  ))}
                </div>
              )}
              <Text size={100} className={ui.muted}>
                Based on {t.result.scope.conversations} conversations · {t.result.scope.description}{import.meta.env.MODE !== "demo" && ` · ${(t.result.elapsedMs / 1000).toFixed(1)}s`}
              </Text>
              {i === turns.length - 1 && t.result.followUps.length > 0 && (
                <div className={s.chips}>
                  {t.result.followUps.map((f) => (
                    <Badge key={f} appearance="outline" style={{ cursor: "pointer", padding: "10px 8px" }} onClick={() => submit(f)}>{f}</Badge>
                  ))}
                </div>
              )}
            </Card>
          )}
        </div>
      ))}
      <div ref={endRef} />

      <div className={s.composer}>
        <Textarea
          style={{ flexGrow: 1 }}
          resize="vertical"
          placeholder="Ask about topics, trends, locations, products, repeat contacts…"
          value={input}
          onChange={(_, d) => setInput(d.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void submit(input);
            }
          }}
        />
        <Button appearance="primary" icon={<Send20Filled />} disabled={busy || !input.trim()} onClick={() => submit(input)}>Ask</Button>
      </div>
    </div>
  );
}
