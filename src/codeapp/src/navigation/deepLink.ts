/**
 * Deep linking for Vox inside a Power Apps Code App.
 *
 * The Code App runs in a cross-origin iframe under apps.powerapps.com, so the app
 * cannot change the outer address bar. Instead:
 *  - Internally we use hash routing (#/topics/123?range=30d).
 *  - Inbound links pass the target route as query params on the *play URL*, which
 *    the host forwards to us via getContext().app.queryParams.
 *  - Outbound "Copy link" rebuilds a play URL carrying the current route.
 *
 * Supported inbound params:
 *  - `p`     : full in-app route incl. search, URL-encoded (e.g. `/topics/abc?range=30d`). Wins if present.
 *  - `view`  : friendly entity view (account|contact|case|conversation|issue|topic|...) with `id`.
 *  - any other params are carried through as route search params (e.g. range, channel).
 */

export const PLAY_HOST = "https://apps.powerapps.com";

/** Params injected by the local dev host which must never leak into routes or shared links. */
const RESERVED_PARAMS = new Set(["p", "view", "id", "tenantid", "_localappurl", "_localconnectionurl", "hidenavbar", "source"]);

/** Friendly `view` names → in-app route builders. Keep in sync with routes.tsx. */
export const VIEW_ROUTES: Record<string, (id?: string) => string> = {
  home: () => "/",
  overview: () => "/overview",
  opportunity: (id) => id ? "/?team=revenue&item=deal:"+id : "/?team=revenue",
  brief: () => "/brief",
  priorities: () => "/priorities",
  actions: () => "/actions",
  live: () => "/live",
  topics: () => "/topics",
  topic: (id) => (id ? `/topics/${id}` : "/topics"),
  customers: () => "/customers",
  account: (id) => (id ? `/accounts/${id}` : "/customers"),
  contact: (id) => (id ? `/contacts/${id}` : "/customers"),
  case: (id) => (id ? `/cases/${id}` : "/conversations"),
  conversation: (id) => (id ? `/conversations/${id}` : "/conversations"),
  conversations: () => "/conversations",
  issue: (id) => (id ? `/issues/${id}` : "/repeat"),
  repeat: () => "/repeat",
  friction: () => "/friction",
  trends: () => "/trends",
  insight: (id) => (id ? `/insights/${id}` : "/"),
  ask: () => "/ask",
  admin: () => "/admin",
};

const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_ROUTE_RE = /^\/[A-Za-z0-9\-_/]*$/;

/**
 * Resolve the initial in-app route from the play URL query params.
 * Returns null when no deep link was requested (app should show Home).
 * Untrusted input: only well-formed routes are accepted.
 */
export function resolveInitialRoute(queryParams: Record<string, string> | undefined): string | null {
  if (!queryParams) return null;
  const params = lowerKeys(queryParams);

  if (params.p) {
    const decoded = params.p.startsWith("/") ? params.p : safeDecode(params.p);
    if (decoded) {
      const [path, search = ""] = decoded.split("?", 2);
      if (SAFE_ROUTE_RE.test(path)) return search ? `${path}?${search}` : path;
    }
  }

  if (params.view) {
    const builder = VIEW_ROUTES[params.view.toLowerCase()];
    if (builder) {
      const id = params.id && GUID_RE.test(params.id) ? params.id.toLowerCase() : undefined;
      const path = builder(id);
      const extra = carryThroughParams(params);
      return extra ? path + (path.includes("?") ? "&" : "?") + extra : path;
    }
  }

  return null;
}

/** Build a shareable play URL that reopens the app at `route` (path + optional search). */
export function buildShareUrl(opts: { environmentId: string; appId: string; route: string; tenantId?: string }): string {
  const url = new URL(`${PLAY_HOST}/play/e/${encodeURIComponent(opts.environmentId)}/app/${encodeURIComponent(opts.appId)}`);
  if (opts.tenantId) url.searchParams.set("tenantId", opts.tenantId);
  const route = opts.route.startsWith("/") ? opts.route : `/${opts.route}`;
  if (route !== "/") url.searchParams.set("p", route);
  return url.toString();
}

/** Build a model-driven app URL that opens a Dataverse record in D365. */
export function buildRecordUrl(orgUrl: string, entityLogicalName: string, id: string, appId?: string): string {
  const url = new URL("/main.aspx", orgUrl);
  if (appId) url.searchParams.set("appid", appId);
  url.searchParams.set("pagetype", "entityrecord");
  url.searchParams.set("etn", entityLogicalName);
  url.searchParams.set("id", id.replace(/[{}]/g, ""));
  return url.toString();
}

function carryThroughParams(params: Record<string, string>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (!RESERVED_PARAMS.has(k) && /^[a-z0-9_]{1,32}$/.test(k)) sp.set(k, v);
  }
  return sp.toString();
}

function lowerKeys(o: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(o)) out[k.toLowerCase()] = v;
  return out;
}

function safeDecode(s: string): string | null {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
}

/** A task can be edited outside Vox. Only restore known in-app evidence routes. */
export function taskEvidence(description:string) {
  const marker = "Review in Vox: ";
  const start = description.lastIndexOf(marker);
  if (start < 0) return;
  const [raw] = description.slice(start+marker.length).split(/\s/);
  try {
    const link = new URL(raw);
    const local = import.meta.env.MODE==="demo" && link.origin===window.location.origin && link.pathname==="/";
    if (!local && (link.origin !== PLAY_HOST || !link.pathname.startsWith("/play/e/"))) return;
    const p = local ? link.hash.slice(1) : link.searchParams.get("p");
    if (!p) return;
    const [path] = p.split("?");
    if (path !== "/" && path !== "/priorities" && !(path.startsWith("/conversations/") && GUID_RE.test(path.slice("/conversations/".length)))) return;
    return {path:p, note:description.replace(marker+raw,"").trim()};
  } catch { return; }
}
