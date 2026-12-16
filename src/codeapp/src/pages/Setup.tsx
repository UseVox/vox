import { foundryOrigin } from "../data/foundry";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Badge, Button, Card, Checkbox, Dropdown, Field, Input, MessageBar, MessageBarBody, Option, ProgressBar, Radio, RadioGroup, Spinner, Text, Textarea, Title3,
  makeStyles, tokens,
} from "@fluentui/react-components";
import { Add16Regular, Checkmark20Filled, Delete16Regular, Sparkle20Regular, ArrowLeft20Regular, ArrowRight20Regular } from "@fluentui/react-icons";
import {
  discover, industries, loadExistingTopics, loadSetupState, runBackfill, saveSetup, suggestTopics, testModel,
  type DiscoverResult, type SetupState, type SourceInfo, type TopicDraft,
} from "../data/setup";
import { PageHeader } from "../components/ui";
import { useUi } from "../components/format";

const STEPS = ["Your organisation", "Data sources", "AI model", "Topics", "History", "Finish"];

const useStyles = makeStyles({
  wrap: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalL, maxWidth: "1000px" },
  steps: { display: "flex", gap: tokens.spacingHorizontalS, flexWrap: "wrap" },
  step: { display: "flex", alignItems: "center", gap: "6px", padding: "6px 12px", borderRadius: "16px", backgroundColor: tokens.colorNeutralBackground3, cursor: "pointer" },
  stepActive: { backgroundColor: tokens.colorBrandBackground, color: tokens.colorNeutralForegroundOnBrand },
  card: { padding: tokens.spacingVerticalXL, display: "flex", flexDirection: "column", gap: tokens.spacingVerticalM },
  nav: { display: "flex", justifyContent: "space-between" },
  topic: { display: "grid", gridTemplateColumns: "minmax(160px, 1fr) minmax(0, 2fr) auto", gap: tokens.spacingHorizontalS, alignItems: "start" },
  child: { marginLeft: "28px" },
  log: { fontFamily: tokens.fontFamilyMonospace, fontSize: tokens.fontSizeBase200, backgroundColor: tokens.colorNeutralBackground3, padding: tokens.spacingVerticalS, borderRadius: tokens.borderRadiusMedium },
});

export function Setup() {
  const s = useStyles();
  const ui = useUi();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const templates = useMemo(() => industries(), []);
  const [step, setStep] = useState(0);
  const [state, setState] = useState<SetupState>();
  const [industryKey, setIndustryKey] = useState<string>("");
  const [industry, setIndustry] = useState("");
  const [description, setDescription] = useState("");
  const [disc, setDisc] = useState<DiscoverResult>();
  const [sources, setSources] = useState<SourceInfo[]>([]);
  const [discError, setDiscError] = useState<string>();
  const [endpoint, setEndpoint] = useState("");
  const [deployment, setDeployment] = useState("");
  const [authMode, setAuthMode] = useState("apikey");
  const [provider, setProvider] = useState<"foundry" | "aibuilder">("foundry");
  const [apiKey, setApiKey] = useState("");
  const [test, setTest] = useState<{ ok: boolean; message: string; latencyMs: number }>();
  const [testing, setTesting] = useState(false);
  const [topics, setTopics] = useState<TopicDraft[]>([]);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestNote, setSuggestNote] = useState<string>();
  const [months, setMonths] = useState("0");
  const [saving, setSaving] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string>();
  const [backfill, setBackfill] = useState<{ table: string; processed: number; captured: number; queue: number; done: boolean; finished?: boolean; stopped?: boolean }>();
  const stopRef = useRef(false);

  useEffect(() => {
    void (async () => {
      const st = await loadSetupState();
      setState(st);
      setIndustry(st.industry);
      setDescription(st.companyDescription);
      setIndustryKey(templates.find((t) => t.name === st.industry)?.key ?? "");
      if (st.model) {
        setEndpoint(st.model.endpoint);
        setDeployment(st.model.deployment);
        setAuthMode(st.model.authMode === "aibuilder" ? "apikey" : st.model.authMode);
        setProvider(st.model.provider);
      }
      // Each run must explicitly opt in to historical processing.
      if (st.topicCount > 0) setTopics(await loadExistingTopics());
    })().catch(e => setError(e instanceof Error ? e.message : String(e)));
    return () => { stopRef.current = true; };
  }, [templates]);

  useEffect(() => {
    if (step === 1 && !disc) {
      discover()
        .then((d) => { setDisc(d); setSources(d.sources); })
        .catch((e) => setDiscError(e.message));
    }
  }, [step, disc]);

  const template = templates.find((t) => t.key === industryKey);

  const origin = foundryOrigin(endpoint);
  const reuseKey = state?.model?.hasKey && origin && origin === foundryOrigin(state.model.endpoint) && deployment.trim() === state.model.deployment;
  const ready = provider === "aibuilder" ? !!disc?.aiBuilderPrompt : !!origin && !!deployment.trim() && (authMode === "managedidentity" || !!apiKey.trim() || !!reuseKey);
  const savedProvider = state?.model;
  const canSuggest = !!savedProvider && provider === savedProvider.provider && !apiKey.trim() &&
    (provider === "aibuilder" ? disc?.aiBuilderPrompt?.id === savedProvider.deployment :
      origin === foundryOrigin(savedProvider.endpoint) && deployment.trim() === savedProvider.deployment && authMode === savedProvider.authMode);
  const canNext = [
    !!industry.trim(),
    sources.some((x) => x.enabled),
    ready && !!test?.ok && !testing,
    !suggesting && topics.length >= 3 && topics.every(t => t.name.trim() && t.children?.every(c => c.name.trim()) !== false),
    true,
    true,
  ][step];

  const doSuggest = async () => {
    setSuggesting(true);
    setSuggestNote(undefined);
    try {
      const r = await suggestTopics(industry, description, template);
      setTopics(r.topics);
      setSuggestNote(`Suggested from ${template ? `the ${template.name} template and ` : ""}a scan of ${r.sampleSize} recent conversations. Edit anything below.`);
    } catch (e) {
      setSuggestNote(`Couldn't suggest topics: ${(e as Error).message}. Make sure the AI model step is complete.`);
    } finally {
      setSuggesting(false);
    }
  };

  const save = async () => {
    setSaving(true);
    setError(undefined);
    setLog([]);
    try {
      await saveSetup(
        {
          industry, companyDescription: description,
          model: provider === "aibuilder" ? { provider, endpoint: "aibuilder", deployment: disc?.aiBuilderPrompt?.id ?? "", authMode: "aibuilder" } : { provider, endpoint: origin!, deployment, apiKey: authMode==="apikey" ? apiKey : "", authMode },
          sources, topics, backfillMonths: Number(months),
        },
        (m) => setLog((l) => [...l, m]),
      );
      setSaved(true);
      qc.invalidateQueries();
      if (Number(months) > 0) {
        stopRef.current = false;
        const tables = sources.filter((x) => x.enabled && x.records !== 0).map((x) => x.table);
        await runBackfill(tables, Number(months), (p) => setBackfill(p), () => stopRef.current);
        setBackfill((b) => (b ? { ...b, finished: true, stopped:stopRef.current } : b));
        qc.invalidateQueries();
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const updateTopic = (path: number[], patch: Partial<TopicDraft> | null) =>
    setTopics((ts) => {
      const copy: TopicDraft[] = JSON.parse(JSON.stringify(ts));
      if (path.length === 1) {
        if (patch === null) copy.splice(path[0], 1);
        else Object.assign(copy[path[0]], patch);
      } else {
        const kids = copy[path[0]].children ?? (copy[path[0]].children = []);
        if (patch === null) kids.splice(path[1], 1);
        else Object.assign(kids[path[1]], patch);
      }
      return copy;
    });

  if (!state && error) return <MessageBar intent="error"><MessageBarBody>Could not load setup. Check the Vox Admin role. {error}</MessageBarBody></MessageBar>;
  if (!state) return <Spinner label="Loading setup…" style={{ marginTop: 48 }} />;

  return (
    <div className={s.wrap}>
      <PageHeader title="Set up Vox" subtitle="A few minutes to connect your data, choose an AI model and agree how conversations are categorised. You can re-run setup any time." />
      <div className={s.steps}>
        {STEPS.map((label, i) => (
          <div key={label} className={`${s.step} ${i === step ? s.stepActive : ""}`} onClick={() => !saving && !testing && !suggesting && i <= step && setStep(i)}>
            {i < step ? <Checkmark20Filled /> : <Badge size="small" appearance={i === step ? "filled" : "outline"}>{i + 1}</Badge>}
            <Text>{label}</Text>
          </div>
        ))}
      </div>

      <Card className={s.card}>
        {step === 0 && (
          <>
            <Title3>About your organisation</Title3>
            <Field label="Industry" hint="Vox starts from an industry topic template, then adapts it to your data.">
              <Dropdown
                placeholder="Choose an industry"
                value={template?.name ?? (industry || "")}
                selectedOptions={industryKey ? [industryKey] : []}
                onOptionSelect={(_, d) => {
                  setIndustryKey(d.optionValue ?? "");
                  const t = templates.find((x) => x.key === d.optionValue);
                  setIndustry(t?.name ?? "Other");
                }}
              >
                {templates.map((t) => <Option key={t.key} value={t.key} text={t.name}>{t.name}</Option>)}
                <Option value="" text="Other">Other</Option>
              </Dropdown>
            </Field>
            {!industryKey && <Field label="Your industry"><Input value={industry} onChange={(_, d) => setIndustry(d.value)} placeholder="e.g. Higher education" /></Field>}
            <Field label="What does your organisation do?" hint="One or two sentences: products, services, customers. This helps the AI understand your conversations.">
              <Textarea value={description} onChange={(_, d) => setDescription(d.value)} rows={3} placeholder="e.g. UK broadband, TV and mobile provider serving residential and small business customers." />
            </Field>
          </>
        )}

        {step === 1 && (
          <>
            <Title3>Where your customer conversations live</Title3>
            <Text className={ui.muted}>Vox sends enabled activity content to your AI provider and stores summaries and supporting quotes in Dataverse. Every activity table in your environment is listed, including custom ones.</Text>
            {discError && <MessageBar intent="error"><MessageBarBody>{discError}</MessageBarBody></MessageBar>}
            {!disc && !discError && <Spinner size="small" label="Scanning your environment…" />}
            {disc && (
              <>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <Text size={200}>Detected:</Text>
                  {disc.apps.map((a) => <Badge key={a} appearance="tint">{a}</Badge>)}
                </div>
                {sources.some(x=>x.enabled && x.table==="task") && <MessageBar intent="warning"><MessageBarBody>Task capture includes internal follow-ups created by Vox. Leave Task off to keep these out of customer analysis.</MessageBarBody></MessageBar>}
                <table className={ui.table}>
                  <thead><tr><th></th><th>Activity</th><th>Table</th><th>Records</th><th></th></tr></thead>
                  <tbody>
                    {sources.map((src, i) => (
                      <tr key={src.table}>
                        <td><Checkbox aria-label={src.label} checked={src.enabled} onChange={(_, d) => setSources((xs) => xs.map((x, j) => (j === i ? { ...x, enabled: !!d.checked } : x)))} /></td>
                        <td>{src.label}</td>
                        <td><Text size={200} className={ui.muted}>{src.table}</Text></td>
                        <td>{src.records < 0 ? "Unknown" : src.records.toLocaleString()}</td>
                        <td>
                          {src.recommended && <Badge size="small" appearance="tint" color="success">Recommended</Badge>}{" "}
                          {src.custom && <Badge size="small" appearance="tint">Custom</Badge>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </>
        )}

        {step === 2 && (
          <>
            <Title3>AI model</Title3>
            <RadioGroup value={provider} onChange={(_, d) => { setProvider(d.value as "foundry" | "aibuilder"); setTest(undefined); }}>
              <Radio value="foundry" label="Azure AI Foundry (recommended): your own model deployment, pay per token" />
              <Radio
                value="aibuilder"
                disabled={!disc?.aiBuilderPrompt}
                label={disc?.aiBuilderPrompt ? "AI Builder / Copilot Studio: runs inside Power Platform, billed in Copilot Credits" : "AI Builder / Copilot Studio: install the VoxCopilot add-on solution to enable"}
              />
            </RadioGroup>
            {provider === "aibuilder" && (
              <MessageBar intent="info">
                <MessageBarBody>
                  Vox will use the <b>{disc?.aiBuilderPrompt?.name}</b> prompt. You can choose its model in AI Hub → Prompts. AI Builder uses Copilot credits.
                </MessageBarBody>
              </MessageBar>
            )}
            {provider === "foundry" && (<>
            <Field label="Resource endpoint" validationMessage={endpoint && !origin ? "Use the HTTPS Azure resource root without a project or API path." : undefined} hint={import.meta.env.MODE==="demo"?"This example uses a simulated model. No credentials are needed.":"Vox calls the deployment directly for analysis, explanations and Ask Vox. No agent ID is needed."}>
              <Input readOnly={import.meta.env.MODE === "demo"} value={endpoint} onChange={(_, d) => { setTest(undefined); setApiKey(""); setEndpoint(d.value); }} placeholder="https://<resource>.cognitiveservices.azure.com" />
            </Field>
            <Field label="Deployment name" hint="Use the deployment name for a model supporting JSON output and minimal and low reasoning effort, such as gpt-5-mini.">
              <Input readOnly={import.meta.env.MODE === "demo"} value={deployment} onChange={(_, d) => { setTest(undefined); setDeployment(d.value); }} placeholder="vox-fast" />
            </Field>
            <Field label="Authentication">
              <RadioGroup layout="horizontal" value={authMode} onChange={(_, d) => { setTest(undefined); setAuthMode(d.value); }}>
                <Radio disabled={import.meta.env.MODE === "demo"} value="apikey" label="API key" />
                <Radio value="managedidentity" label="Managed identity (recommended for production)" />
              </RadioGroup>
            </Field>
            {authMode === "apikey" && (
              <Field label="API key" hint={reuseKey ? "A key is already stored. Leave blank to keep it." : "Stored in a column-secured field; never shown again."}>
                <Input type="password" readOnly={import.meta.env.MODE === "demo"} value={apiKey} onChange={(_, d) => { setTest(undefined); setApiKey(d.value); }} />
              </Field>
            )}
            </>)}
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <Button
                disabled={testing || !ready}
                onClick={async () => {
                  setTesting(true);
                  setTest(undefined);
                  try {
                    setTest(provider === "aibuilder" ? await testModel("aibuilder", disc!.aiBuilderPrompt!.id, "", "aibuilder") : await testModel(origin!, deployment.trim(), authMode==="apikey" ? apiKey.trim() : "", authMode));
                  }
                  catch (e) { setTest({ ok: false, message: (e as Error).message, latencyMs: 0 }); }
                  finally { setTesting(false); }
                }}
              >
                {testing ? "Testing…" : "Test connection"}
              </Button>
              {test && (
                <MessageBar intent={test.ok ? "success" : "error"} style={{ flexGrow: 1 }}>
                  <MessageBarBody>{test.ok ? `Connected (${test.latencyMs} ms).` : test.message}</MessageBarBody>
                </MessageBar>
              )}
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <Title3>How conversations are categorised</Title3>
            <Text className={ui.muted}>{canSuggest ? "Suggestions use the saved model and previously enabled sources. Save any changes first to use them for suggestions." : "Start with an industry template or add at least three topics. After saving, reopen setup to suggest topics from enabled sources."}</Text>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <Button appearance="primary" icon={<Sparkle20Regular />} disabled={!canSuggest || suggesting} onClick={doSuggest}>
                {suggesting ? "Scanning conversations…" : "Suggest topics from my data"}
              </Button>
              {template && <Button onClick={() => setTopics(JSON.parse(JSON.stringify(template.topics)))}>Use the {template.name} template</Button>}
              <Button icon={<Add16Regular />} onClick={() => setTopics((t) => [...t, { name: "New topic", description: "", lenses: "Service", children: [] }])}>Add topic</Button>
            </div>
            {suggesting && <ProgressBar />}
            {suggestNote && <MessageBar intent="info"><MessageBarBody>{suggestNote}</MessageBarBody></MessageBar>}
            {topics.map((t, i) => (
              <div key={i} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div className={s.topic}>
                  <Input value={t.name} onChange={(_, d) => updateTopic([i], { name: d.value })} />
                  <Input value={t.description} onChange={(_, d) => updateTopic([i], { description: d.value })} placeholder="One sentence that helps classify conversations" />
                  <div style={{ display: "flex" }}>
                    {t.sampleShare !== undefined && <Badge appearance="tint" style={{ marginRight: 4 }}>{Math.round(t.sampleShare * 100)}%</Badge>}
                    <Button size="small" appearance="subtle" icon={<Add16Regular />} title="Add subtopic" onClick={() => updateTopic([i], { children: [...(t.children ?? []), { name: "New subtopic", description: "" }] })} />
                    <Button size="small" appearance="subtle" icon={<Delete16Regular />} title="Remove" onClick={() => updateTopic([i], null)} />
                  </div>
                </div>
                {(t.children ?? []).map((c, j) => (
                  <div key={j} className={`${s.topic} ${s.child}`}>
                    <Input size="small" value={c.name} onChange={(_, d) => updateTopic([i, j], { name: d.value })} />
                    <Input size="small" value={c.description} onChange={(_, d) => updateTopic([i, j], { description: d.value })} />
                    <Button size="small" appearance="subtle" icon={<Delete16Regular />} onClick={() => updateTopic([i, j], null)} />
                  </div>
                ))}
              </div>
            ))}
          </>
        )}

        {step === 4 && (
          <>
            <Title3>History</Title3>
            <Text>Start with new activities or choose how far back to analyse conversations. Including older activities increases model usage.</Text>
            <Text className={ui.muted}>Vox can analyse past conversations so trends and year-on-year comparisons work from day one. This runs in the background and uses AI tokens (roughly 3,000 per conversation).</Text>
            <RadioGroup value={months} onChange={(_, d) => setMonths(d.value)}>
              <Radio value="0" label="Don't analyse history: start from today" />
              <Radio value="3" label="Last 3 months" />
              <Radio value="6" label="Last 6 months" />
              <Radio value="12" label="Last 12 months" />
              <Radio value="14" label="Last 14 months (enables year-on-year comparisons)" />
            </RadioGroup>
            {sources.length > 0 && Number(months) > 0 && (
              <Text size={200} className={ui.muted}>
                {sources.some(x => x.enabled && x.records < 0)
                  ? "The activity count is unavailable. Backfill will include all selected sources within this period."
                  : `Up to ${sources.filter(x => x.enabled).reduce((a, x) => a + x.records, 0).toLocaleString()} records across ${sources.filter(x => x.enabled).length} sources before date limits.`}
              </Text>
            )}
          </>
        )}

        {step === 5 && (
          <>
            <Title3>Review and finish</Title3>
            {!test?.ok && !saved && <MessageBar intent="warning"><MessageBarBody>Connection unverified. Return to AI model and run Test connection before starting a large backfill.</MessageBarBody></MessageBar>}
            <ul style={{ margin: 0 }}>
              <li><b>Industry:</b> {industry}</li>
              <li><b>Sources:</b> {sources.filter((x) => x.enabled).map((x) => x.label).join(", ") || "(unchanged)"}</li>
              <li><b>AI model:</b> {provider === "aibuilder" ? `AI Builder prompt "${disc?.aiBuilderPrompt?.name}" (Copilot Credits)` : `${deployment} at ${endpoint} (${authMode === "apikey" ? "API key" : "managed identity"})`}</li>
              <li><b>Topics:</b> {topics.length} topics, {topics.reduce((a, t) => a + (t.children?.length ?? 0), 0)} subtopics</li>
              <li><b>History:</b> {Number(months) ? `last ${months} months` : "none"}</li>
            </ul>
            {error && <MessageBar intent="error"><MessageBarBody>{error}</MessageBarBody></MessageBar>}
            {log.length > 0 && <div className={s.log}>{log.map((l, i) => <div key={i}>{l}</div>)}</div>}
            {backfill && (
              <div>
                <Text>
                  {backfill.stopped ? "History submission stopped. Already submitted records will continue processing." : backfill.finished ? "History submitted. Analysis continues in the background; insights fill in over the next minutes." : `Analysing history: ${backfill.table}. ${backfill.processed.toLocaleString()} records processed`}
                  {!backfill.finished && backfill.queue >= 60 ? " (waiting for the AI to catch up…)" : ""}
                </Text>
                {!backfill.finished && <ProgressBar />}
                {!backfill.finished && <Text size={200} className={ui.muted}>Keep this page open to continue. You can stop and rerun setup later.</Text>}
              </div>
            )}
            <div style={{ display: "flex", gap: 8 }}>
              {!saved && <Button appearance="primary" disabled={saving} onClick={save}>{saving ? "Saving…" : "Save and start"}</Button>}
              {saving && backfill && !backfill.finished && <Button onClick={() => { stopRef.current = true; }}>Stop backfill</Button>}
              {saved && !saving && <Button appearance="primary" onClick={() => navigate("/")}>Open the dashboard</Button>}
            </div>
          </>
        )}
      </Card>

      {step < 5 && (
        <div className={s.nav}>
          <Button icon={<ArrowLeft20Regular />} disabled={step === 0 || testing || suggesting} onClick={() => setStep(step - 1)}>Back</Button>
          <Button appearance="primary" icon={<ArrowRight20Regular />} iconPosition="after" disabled={!canNext} onClick={() => {
            if (step === 2 && !topics.length && template) setTopics(structuredClone(template.topics));
            setStep(step + 1);
          }}>Next</Button>
        </div>
      )}
    </div>
  );
}
