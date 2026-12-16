using System;
using Vox.Plugins.Services;

namespace Vox.Plugins.Steps
{
    /// <summary>
    /// Async post-operation on Create/Update of every enabled activity table (email, phonecall, msdyn_ocliveworkitem, ...).
    /// Creates or refreshes the Conversation Insight for the activity and queues it for analysis.
    /// </summary>
    public class CaptureActivity : PluginBase
    {
        public CaptureActivity(string unsecure, string secure) : base(typeof(CaptureActivity)) { }

        protected override void ExecuteDataversePlugin(ILocalPluginContext ctx)
        {
            var ec = ctx.PluginExecutionContext;
            if (ec.Depth > 3) return;
            var target = ec.PrimaryEntityName;
            var id = ec.PrimaryEntityId;
            if (id == Guid.Empty) return;
            new CaptureService(ctx.OrgSvcFactory.CreateOrganizationService(null), ctx.TracingService).Capture(target, id);
        }
    }
}
