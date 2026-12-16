using System;
using Microsoft.Xrm.Sdk;
using Vox.Plugins.Services;

namespace Vox.Plugins.Steps
{
    internal static class Api
    {
        public static string In(ILocalPluginContext ctx, string name) =>
            ctx.PluginExecutionContext.InputParameters.Contains(name) ? ctx.PluginExecutionContext.InputParameters[name] as string : null;

        public static Func<string[], string> Token(ILocalPluginContext ctx)
        {
            var mi = (IManagedIdentityService)ctx.ServiceProvider.GetService(typeof(IManagedIdentityService));
            return scopes => mi?.AcquireToken(scopes);
        }

        public static IOrganizationService System(ILocalPluginContext ctx) => ctx.OrgSvcFactory.CreateOrganizationService(null);

        /// <summary>Runs as the calling user so Dataverse security limits what is retrieved.</summary>
        public static IOrganizationService User(ILocalPluginContext ctx) => ctx.OrgSvcFactory.CreateOrganizationService(ctx.PluginExecutionContext.InitiatingUserId);

        public static void Run(ILocalPluginContext ctx, Func<string> body)
        {
            try { ctx.PluginExecutionContext.OutputParameters["ResultJson"] = body(); }
            catch (InvalidPluginExecutionException) { throw; }
            catch (Exception ex) { throw new InvalidPluginExecutionException(ex.Message, ex); }
        }
    }

    public class WatchDigestApi : PluginBase
    {
        public WatchDigestApi(string u, string s) : base(typeof(WatchDigestApi)) { }
        protected override void ExecuteDataversePlugin(ILocalPluginContext ctx) =>
            Api.Run(ctx, () => WatchDigest.Run(Api.User(ctx), ctx.PluginExecutionContext.InitiatingUserId));
    }

    /// <summary>vox_Ask — In: Question, FiltersJson, HistoryJson. Out: ResultJson.</summary>
    public class AskApi : PluginBase
    {
        public AskApi(string u, string s) : base(typeof(AskApi)) { }
        protected override void ExecuteDataversePlugin(ILocalPluginContext ctx) =>
            Api.Run(ctx, () => new AskService(Api.System(ctx), Api.User(ctx), ctx.TracingService, Api.Token(ctx)).Ask(Api.In(ctx, "Question"), Api.In(ctx, "FiltersJson"), Api.In(ctx, "HistoryJson")));
    }

    /// <summary>vox_Explain — In: Kind (topic-change | reduce-repeat), TopicId, FiltersJson, Force (bool). Out: ResultJson.</summary>
    public class ExplainApi : PluginBase
    {
        public ExplainApi(string u, string s) : base(typeof(ExplainApi)) { }
        protected override void ExecuteDataversePlugin(ILocalPluginContext ctx)
        {
            var force = ctx.PluginExecutionContext.InputParameters.Contains("Force") && ctx.PluginExecutionContext.InputParameters["Force"] is bool b && b;
            Api.Run(ctx, () => new ExplainService(Api.System(ctx), Api.User(ctx), Api.Token(ctx)).Explain(Api.In(ctx, "Kind") ?? "topic-change", Api.In(ctx, "TopicId"), Api.In(ctx, "FiltersJson"), force));
        }
    }

    /// <summary>vox_Discover — Out: ResultJson (activity tables, counts, detected apps).</summary>
    public class DiscoverApi : PluginBase
    {
        public DiscoverApi(string u, string s) : base(typeof(DiscoverApi)) { }
        protected override void ExecuteDataversePlugin(ILocalPluginContext ctx) =>
            Api.Run(ctx, () => new SetupService(Api.System(ctx), ctx.TracingService, Api.Token(ctx)).Discover());
    }

    /// <summary>vox_TestModel — In: Endpoint, Deployment, ApiKey, AuthMode. Out: ResultJson.</summary>
    public class TestModelApi : PluginBase
    {
        public TestModelApi(string u, string s) : base(typeof(TestModelApi)) { }
        protected override void ExecuteDataversePlugin(ILocalPluginContext ctx) =>
            Api.Run(ctx, () => new SetupService(Api.System(ctx), ctx.TracingService, Api.Token(ctx)).TestModel(Api.In(ctx, "Endpoint"), Api.In(ctx, "Deployment"), Api.In(ctx, "ApiKey"), Api.In(ctx, "AuthMode")));
    }

    /// <summary>vox_SuggestTopics — In: Industry, CompanyDescription, TemplateJson. Out: ResultJson.</summary>
    public class SuggestTopicsApi : PluginBase
    {
        public SuggestTopicsApi(string u, string s) : base(typeof(SuggestTopicsApi)) { }
        protected override void ExecuteDataversePlugin(ILocalPluginContext ctx) =>
            Api.Run(ctx, () => new SetupService(Api.System(ctx), ctx.TracingService, Api.Token(ctx)).SuggestTopics(Api.In(ctx, "Industry"), Api.In(ctx, "CompanyDescription"), Api.In(ctx, "TemplateJson"), 150));
    }

    /// <summary>vox_SyncCaptureSteps — Out: ResultJson ({"changed": n}).</summary>
    public class SyncCaptureStepsApi : PluginBase
    {
        public SyncCaptureStepsApi(string u, string s) : base(typeof(SyncCaptureStepsApi)) { }
        protected override void ExecuteDataversePlugin(ILocalPluginContext ctx) =>
            Api.Run(ctx, () => "{\"changed\":" + new SetupService(Api.System(ctx), ctx.TracingService, Api.Token(ctx)).SyncCaptureSteps() + "}");
    }
}

namespace Vox.Plugins.Steps
{
    /// <summary>
    /// vox_BackfillPage — In: EntityName, Since (ISO date), PageCookie (optional), PageNumber (optional string).
    /// Captures one page (25) of existing records oldest-first and returns {captured, processed, more, cookie, page}.
    /// The setup wizard calls it repeatedly (pacing on the analysis queue) so any activity table can be backfilled.
    /// </summary>
    public class BackfillPageApi : PluginBase
    {
        public BackfillPageApi(string u, string s) : base(typeof(BackfillPageApi)) { }

        protected override void ExecuteDataversePlugin(ILocalPluginContext ctx) => Api.Run(ctx, () =>
        {
            var entity = Api.In(ctx, "EntityName");
            var since = System.DateTime.TryParse(Api.In(ctx, "Since"), out var d) ? d.ToUniversalTime() : System.DateTime.UtcNow.AddMonths(-12);
            var page = int.TryParse(Api.In(ctx, "PageNumber"), out var p) && p > 0 ? p : 1;
            var svc = Api.System(ctx);
            var q = new Microsoft.Xrm.Sdk.Query.QueryExpression(entity)
            {
                ColumnSet = new Microsoft.Xrm.Sdk.Query.ColumnSet(false),
                PageInfo = new Microsoft.Xrm.Sdk.Query.PagingInfo { Count = 25, PageNumber = page, PagingCookie = Api.In(ctx, "PageCookie") },
            };
            q.Criteria.AddCondition("createdon", Microsoft.Xrm.Sdk.Query.ConditionOperator.GreaterEqual, since);
            q.AddOrder("createdon", Microsoft.Xrm.Sdk.Query.OrderType.Ascending);
            var res = svc.RetrieveMultiple(q);
            var capture = new Services.CaptureService(svc, ctx.TracingService);
            var captured = 0;
            foreach (var e in res.Entities)
            {
                try { if (capture.Capture(entity, e.Id).HasValue) captured++; }
                catch (System.Exception ex) { ctx.Trace($"{entity} {e.Id}: {ex.Message}"); }
            }
            return Core.Json.Serialize(new System.Collections.Generic.Dictionary<string, object>
            {
                ["captured"] = captured, ["processed"] = res.Entities.Count, ["more"] = res.MoreRecords, ["cookie"] = res.PagingCookie, ["page"] = page + 1,
            });
        });
    }
}

namespace Vox.Plugins.Steps
{
    /// <summary>vox_RefreshRollups — In: Since (optional ISO). Recomputes changed days (newest first, ~90s budget). Out: ResultJson {daysProcessed, remaining, watermark}.</summary>
    public class RefreshRollupsApi : PluginBase
    {
        public RefreshRollupsApi(string u, string s) : base(typeof(RefreshRollupsApi)) { }
        protected override void ExecuteDataversePlugin(ILocalPluginContext ctx) => Api.Run(ctx, () =>
        {
            var svc = new Services.RollupService(Api.System(ctx), ctx.TracingService);
            if (System.DateTime.TryParse(Api.In(ctx, "RangeFrom"), out var rf) && System.DateTime.TryParse(Api.In(ctx, "RangeTo"), out var rt))
                return Core.Json.Serialize(svc.RefreshRange(rf, rt));
            System.DateTime? since = System.DateTime.TryParse(Api.In(ctx, "Since"), out var d) ? d.ToUniversalTime() : (System.DateTime?)null;
            return Core.Json.Serialize(svc.RefreshChanged(since));
        });
    }
}
