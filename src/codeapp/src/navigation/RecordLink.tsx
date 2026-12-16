import { Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Input, Link, Text } from "@fluentui/react-components";
import { Open16Regular } from "@fluentui/react-icons";
import { lazy, Suspense, useState } from "react";
import { useHostContext } from "./host";
import { buildRecordUrl } from "./deepLink";

const SampleRecord = import.meta.env.MODE === "demo" ? lazy(()=>import("../../demo/SampleRecord")) : null;

/**
 * Opens a Dynamics 365 record in a new browser tab.
 * The Code App runs inside a nested iframe, where plain target=_blank links can be swallowed by the host;
 * we call window.open from the click handler and, if the browser or host blocks it, show the link to open manually.
 */
export function RecordLink({ entity, id, label }: { entity: string; id?: string; label: string }) {
  const ctx = useHostContext();
  const [blockedUrl, setBlockedUrl] = useState<string>();
  if (SampleRecord && id) return <Suspense><SampleRecord entity={entity} id={id} label={label}/></Suspense>;
  if (!id || !ctx?.app.dataverseOrgUrl) return null;
  const url = buildRecordUrl(ctx.app.dataverseOrgUrl, entity, id);

  const open = () => {
    let w: Window | null = null;
    try {
      w = window.open(url, "_blank", "noopener=no");
    } catch {
      w = null;
    }
    if (w) {
      try {
        w.opener = null;
      } catch {
        /* cross-origin */
      }
    } else setBlockedUrl(url);
  };

  return (
    <>
      <Button size="small" appearance="subtle" icon={<Open16Regular />} onClick={open} title={url}>
        {label}
      </Button>
      <Dialog open={!!blockedUrl} onOpenChange={(_, d) => !d.open && setBlockedUrl(undefined)}>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>Open in Dynamics 365</DialogTitle>
            <DialogContent>
              <Text block>Your browser blocked the new tab. Open the record with this link:</Text>
              <Input readOnly value={blockedUrl ?? ""} style={{ width: "100%", margin: "8px 0" }} onFocus={(e) => e.target.select()} />
              <Link href={blockedUrl} target="_top">Open here instead</Link>
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" onClick={() => setBlockedUrl(undefined)}>Close</Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </>
  );
}
