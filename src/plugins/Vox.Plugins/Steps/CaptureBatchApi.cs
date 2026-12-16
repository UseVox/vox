using System;
using Vox.Plugins.Services;

namespace Vox.Plugins.Steps
{
    /// <summary>
    /// Custom API vox_CaptureBatch (unbound action): captures a batch of existing records into Conversation Insights.
    /// Used by onboarding/backfill so history is processed without touching the source records.
    /// In: EntityName (string), Ids (string[]). Out: Captured (int).
    /// </summary>
    public class CaptureBatchApi : PluginBase
    {
        public CaptureBatchApi(string unsecure, string secure) : base(typeof(CaptureBatchApi)) { }

        protected override void ExecuteDataversePlugin(ILocalPluginContext ctx)
        {
            var ec = ctx.PluginExecutionContext;
            var entity = (string)ec.InputParameters["EntityName"];
            var ids = (string[])ec.InputParameters["Ids"];
            var svc = new CaptureService(ctx.OrgSvcFactory.CreateOrganizationService(null), ctx.TracingService);
            var count = 0;
            foreach (var raw in ids ?? new string[0])
            {
                if (!Guid.TryParse(raw, out var id)) continue;
                try
                {
                    if (svc.Capture(entity, id).HasValue) count++;
                }
                catch (Exception ex)
                {
                    ctx.Trace($"Capture failed for {entity} {id}: {ex.Message}");
                }
            }
            ec.OutputParameters["Captured"] = count;
        }
    }
}
