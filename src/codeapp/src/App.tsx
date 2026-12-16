import { FluentProvider, webLightTheme } from "@fluentui/react-components";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HashRouter, Route, Routes } from "react-router";
import { HostContextProvider } from "./navigation/HostContext";
import { DeepLinkBootstrap } from "./navigation/DeepLinkBootstrap";
import { AppShell } from "./shell/AppShell";
import { Placeholder } from "./pages/Placeholder";
import { lazy, Suspense } from "react";
import { Loading } from "./components/ui";


// Pages are code-split so the shell paints quickly inside the Power Apps host.
const Today = lazy(() => import("./pages/Today").then(m=>({default:m.Today})));
const Leadership = lazy(() => import("./pages/Leadership").then(m=>({default:m.Leadership})));
const Priorities = lazy(() => import("./pages/Priorities").then(m=>({default:m.Priorities})));
const Actions = lazy(() => import("./pages/Actions").then(m=>({default:m.Actions})));
const Dashboard = lazy(() => import("./pages/Dashboard").then((m) => ({ default: m.Dashboard })));
const Topics = lazy(() => import("./pages/Topics").then((m) => ({ default: m.Topics })));
const TopicDetail = lazy(() => import("./pages/Topics").then((m) => ({ default: m.TopicDetail })));
const Customers = lazy(() => import("./pages/Customers").then((m) => ({ default: m.Customers })));
const Repeat = lazy(() => import("./pages/Repeat").then((m) => ({ default: m.Repeat })));
const Friction = lazy(() => import("./pages/Friction").then((m) => ({ default: m.Friction })));
const Conversations = lazy(() => import("./pages/Conversations").then((m) => ({ default: m.Conversations })));
const ConversationDetail = lazy(() => import("./pages/Conversations").then((m) => ({ default: m.ConversationDetail })));
const IssueDetail = lazy(() => import("./pages/Conversations").then((m) => ({ default: m.IssueDetail })));
const Trends = lazy(() => import("./pages/Trends").then((m) => ({ default: m.Trends })));
const Live = lazy(() => import("./pages/Live").then((m) => ({ default: m.Live })));
const Ask = lazy(() => import("./pages/Ask").then((m) => ({ default: m.Ask })));
const Account = lazy(() => import("./pages/Account").then((m) => ({ default: m.Account })));
const Lenses = lazy(() => import("./pages/Lenses").then((m) => ({ default: m.Lenses })));
const Setup = lazy(() => import("./pages/Setup").then((m) => ({ default: m.Setup })));
const Admin = lazy(() => import("./pages/Admin").then((m) => ({ default: m.Admin })));

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 60_000, refetchOnWindowFocus: false } },
});

export default function App() {
  return (
    <FluentProvider theme={{ ...webLightTheme, colorBrandBackground: "#5c42e9", colorBrandBackgroundHover: "#4933c8", colorBrandForeground1: "#533ad9", colorBrandStroke1: "#6045ef", colorBrandBackground2: "#f0eeff", colorNeutralForeground1: "#192039", colorNeutralForeground3: "#626d83" }} style={{ height: "100%" }}>
      <QueryClientProvider client={queryClient}>
        <HostContextProvider>
          {/* Hash routing: the Code App host cannot rewrite paths (see docs/architecture-and-plan.md §7.1). */}
          <HashRouter>
            <DeepLinkBootstrap />
            <Suspense fallback={<Loading label="Loading…" />}>
            <Routes>
              <Route element={<AppShell />}>
                <Route path="brief" element={<Leadership />} />
                <Route path="priorities" element={<Priorities />} />
                <Route path="actions" element={<Actions />} />
                <Route index element={<Today />} />
                <Route path="overview" element={<Dashboard />} />
                <Route path="live" element={<Live />} />
                <Route path="topics" element={<Topics />} />
                <Route path="topics/:id" element={<TopicDetail />} />
                <Route path="customers" element={<Customers />} />
                <Route path="accounts/:id" element={<Account />} />
                <Route path="contacts/:id" element={<Account entity="contact" />} />
                <Route path="cases/:id" element={<Account entity="case" />} />
                <Route path="repeat" element={<Repeat />} />
                <Route path="issues/:id" element={<IssueDetail />} />
                <Route path="friction" element={<Friction />} />
                <Route path="trends" element={<Trends />} />
                <Route path="lenses" element={<Lenses />} />
                <Route path="conversations" element={<Conversations />} />
                <Route path="conversations/:id" element={<ConversationDetail />} />
                <Route path="insights/:id" element={<ConversationDetail />} />
                <Route path="ask" element={<Ask />} />
                <Route path="admin" element={<Admin />} />
                <Route path="admin/setup" element={<Setup />} />
                <Route path="setup" element={<Setup />} />
                <Route path="*" element={<Placeholder title="Not found" description="This view doesn't exist." />} />
              </Route>
            </Routes>
            </Suspense>
          </HashRouter>
        </HostContextProvider>
      </QueryClientProvider>
    </FluentProvider>
  );
}
