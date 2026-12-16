import { Button, Input, Popover, PopoverSurface, PopoverTrigger, Text, makeStyles, tokens } from "@fluentui/react-components";
import { Link24Regular, Copy20Regular, Open20Regular, Checkmark20Regular } from "@fluentui/react-icons";
import { useMemo, useRef, useState } from "react";
import { useLocation } from "react-router";
import { useHostContext } from "./host";
import { buildShareUrl } from "./deepLink";

const useStyles = makeStyles({
  surface: { width: "420px", display: "flex", flexDirection: "column", gap: tokens.spacingVerticalS },
  row: { display: "flex", gap: tokens.spacingHorizontalS },
  input: { flexGrow: 1 },
});

/**
 * Shows a play URL that reopens Vox at the current view (incl. filters).
 * The clipboard API is often blocked inside the Power Apps host iframe, so we always show the link
 * in a selectable field, try the clipboard, and fall back to execCommand('copy').
 */
export function ShareLinkButton() {
  const s = useStyles();
  const ctx = useHostContext();
  const location = useLocation();
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const url = useMemo(
    () =>
      ctx
        ? buildShareUrl({
            environmentId: ctx.app.environmentId,
            appId: ctx.app.appId,
            tenantId: ctx.user.tenantId,
            route: location.pathname + location.search,
          })
        : import.meta.env.MODE === "demo" ? window.location.origin + "/#" + location.pathname + location.search : "",
    [ctx, location.pathname, location.search],
  );

  const copy = async () => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(url);
      ok = true;
    } catch {
      inputRef.current?.select();
      ok = document.execCommand?.("copy") ?? false;
    }
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } else {
      inputRef.current?.select();
    }
  };

  return (
    <Popover trapFocus positioning="below-end" onOpenChange={(_, d) => d.open && setTimeout(() => inputRef.current?.select(), 0)}>
      <PopoverTrigger disableButtonEnhancement>
        <Button appearance="subtle" icon={<Link24Regular />} disabled={!url}>
          Share
        </Button>
      </PopoverTrigger>
      <PopoverSurface className={s.surface}>
        <Text weight="semibold">Link to this view</Text>
        <Text size={200}>Anyone with access to Vox will open this exact view, filters included.</Text>
        <div className={s.row}>
          <Input ref={inputRef} className={s.input} readOnly value={url} aria-label="Share link" />
          <Button icon={copied ? <Checkmark20Regular /> : <Copy20Regular />} onClick={copy}>
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
        <Button as="a" appearance="transparent" icon={<Open20Regular />} href={url} target="_blank" rel="noopener noreferrer">
          Open in new tab
        </Button>
      </PopoverSurface>
    </Popover>
  );
}
