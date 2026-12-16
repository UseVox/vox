import { useEffect, useState, type ReactNode } from "react";
import { getContext } from "@microsoft/power-apps/app";
import type { IContext } from "@microsoft/power-apps/app";

/**
 * Host context (app/env ids, Dataverse org URL, query params, user).
 * Loaded asynchronously so first paint is never blocked; undefined until ready
 * (and permanently undefined when running outside the Power Apps host, e.g. tests).
 */
import { HostCtx } from "./host";

export function HostContextProvider({ children }: { children: ReactNode }) {
  const [ctx, setCtx] = useState<IContext>();
  useEffect(() => {
    let cancelled = false;
    getContext()
      .then((c) => !cancelled && setCtx(c))
      .catch(() => {
        /* not hosted (local preview without host) */
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return <HostCtx.Provider value={ctx}>{children}</HostCtx.Provider>;
}
