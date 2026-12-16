using System;
using System.Linq;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Vox.Plugins.Core;

namespace Vox.Plugins.Services
{
    /// <summary>Resolves the configured AI model for a purpose (falls back to the fast model when no reasoning model is configured).</summary>
    public static class ModelResolver
    {
        public sealed class Resolved
        {
            public string Name;
            public ModelConfig Config;
        }

        public static Resolved Load(IOrganizationService systemSvc, int purpose, Func<string[], string> acquireToken)
        {
            var row = Find(systemSvc, purpose) ?? (purpose != Vox.PurposeFast ? Find(systemSvc, Vox.PurposeFast) : null);
            if (row == null) throw new InvalidOperationException("No enabled AI model is configured. Complete Vox setup (Admin → Setup).");
            return FromRow(row, acquireToken);
        }

        public static Resolved FromRow(Entity row, Func<string[], string> acquireToken)
        {
            var cfg = new ModelConfig
            {
                Endpoint = row.GetAttributeValue<string>("vox_endpoint"),
                Deployment = row.GetAttributeValue<string>("vox_deployment"),
                MaxTokens = row.GetAttributeValue<int?>("vox_maxtokens") ?? 2500,
                Temperature = (double?)row.GetAttributeValue<decimal?>("vox_temperature"),
                ReasoningEffort = row.GetAttributeValue<string>("vox_reasoningeffort"),
            };
            // AI Builder / Copilot Studio provider (VoxCopilot add-on): vox_deployment holds the prompt's msdyn_aimodel id.
            if (row.GetAttributeValue<OptionSetValue>("vox_provider")?.Value == 586200001)
            {
                if (!Guid.TryParse(row.GetAttributeValue<string>("vox_deployment"), out var promptId))
                    throw new InvalidOperationException("AI Builder model row needs the prompt id in Deployment. Re-run Vox setup.");
                cfg.Provider = "aibuilder";
                cfg.AiBuilderModelId = promptId;
                return new Resolved { Name = row.GetAttributeValue<string>("vox_name"), Config = cfg };
            }
            if (string.Equals(row.GetAttributeValue<string>("vox_authmode"), "managedidentity", StringComparison.OrdinalIgnoreCase))
                cfg.BearerToken = acquireToken?.Invoke(new[] { "https://cognitiveservices.azure.com/.default" }) ?? throw new InvalidOperationException("Managed identity is not available to the plug-in.");
            else
                cfg.ApiKey = row.GetAttributeValue<string>("vox_apikey") ?? throw new InvalidOperationException("AI model has no API key and is not set to managed identity.");
            return new Resolved { Name = row.GetAttributeValue<string>("vox_name"), Config = cfg };
        }

        private static Entity Find(IOrganizationService svc, int purpose)
        {
            var q = new QueryExpression(Vox.AiModel) { ColumnSet = new ColumnSet(true), TopCount = 1 };
            q.Criteria.AddCondition("vox_purpose", ConditionOperator.Equal, purpose);
            q.Criteria.AddCondition("vox_isenabled", ConditionOperator.Equal, true);
            return svc.RetrieveMultiple(q).Entities.FirstOrDefault();
        }
    }
}
