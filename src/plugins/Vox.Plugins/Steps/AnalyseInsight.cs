using System;
using Microsoft.Xrm.Sdk;
using Vox.Plugins.Services;

namespace Vox.Plugins.Steps
{
    /// <summary>
    /// Async post-operation on Create, and on Update of vox_status, of vox_conversationinsight.
    /// Analyses insights that are Pending. Writes back status Processing → Analysed / Skipped / Error,
    /// so the re-trigger on its own update exits immediately.
    /// </summary>
    public class AnalyseInsight : PluginBase
    {
        public AnalyseInsight(string unsecure, string secure) : base(typeof(AnalyseInsight)) { }

        protected override void ExecuteDataversePlugin(ILocalPluginContext ctx)
        {
            var ec = ctx.PluginExecutionContext;
            if (ec.Depth > 4) return;
            if (ec.InputParameters.Contains("Target") && ec.InputParameters["Target"] is Entity target && target.Contains("vox_status")
                && target.GetAttributeValue<OptionSetValue>("vox_status")?.Value != 586200000)
                return; // only Pending triggers analysis

            var mi = (IManagedIdentityService)ctx.ServiceProvider.GetService(typeof(IManagedIdentityService));
            new AnalysisService(ctx.OrgSvcFactory.CreateOrganizationService(null), ctx.TracingService, scopes => mi?.AcquireToken(scopes))
                .Analyse(ec.PrimaryEntityId);
        }
    }
}
