import { useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import { useHostContext } from "./host";
import { resolveInitialRoute } from "./deepLink";

/** Once host context arrives, navigate to the deep-linked route (if any). Runs once. */
export function DeepLinkBootstrap() {
  const ctx = useHostContext();
  const navigate = useNavigate();
  const done = useRef(false);
  useEffect(() => {
    if (done.current || !ctx) return;
    done.current = true;
    const route = resolveInitialRoute(ctx.app.queryParams);
    if (route) navigate(route, { replace: true });
  }, [ctx, navigate]);
  return null;
}
