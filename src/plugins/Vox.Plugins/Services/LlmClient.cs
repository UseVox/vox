using System;
using Microsoft.Xrm.Sdk;
using Vox.Plugins.Core;

namespace Vox.Plugins.Services
{
    /// <summary>
    /// Single entry point for model calls. Routes to Azure AI Foundry (HTTP) or to an AI Builder prompt
    /// (Dataverse Predict message, billed in Copilot Credits) depending on the configured provider.
    /// </summary>
    public static class LlmClient
    {
        public static ModelResponse Complete(IOrganizationService svc, ModelConfig cfg, string system, string user, object jsonSchema)
        {
            if (cfg.Provider == "aibuilder") return AiBuilder(svc, cfg, system, user, jsonSchema);
            var r = new FoundryClient().Complete(cfg, system, user, jsonSchema);
            r.Content = StripFences(r.Content);
            return r;
        }

        /// <summary>
        /// Calls the generic "Vox Generic JSON" AI Builder prompt (inputs VoxInstructions + VoxInput).
        /// The JSON schema is appended to the instructions since prompts return free text.
        /// </summary>
        private static ModelResponse AiBuilder(IOrganizationService svc, ModelConfig cfg, string system, string user, object jsonSchema)
        {
            var instructions = system;
            if (jsonSchema != null)
                instructions += "\n\nReturn ONLY a JSON object that conforms to this JSON schema (all required properties present, no extra properties):\n" + Json.Serialize(jsonSchema);
            var request = new OrganizationRequest("Predict")
            {
                Parameters = new ParameterCollection
                {
                    { "version", "2.0" },
                    { "source", "{\"consumptionSource\":\"PowerApps\",\"partnerSource\":\"AIBuilder\"}" },
                    { "requestv2", new Entity { Attributes = { { "VoxInstructions", instructions }, { "VoxInput", user } } } },
                    { "Target", new EntityReference("msdyn_aimodel", cfg.AiBuilderModelId) },
                },
            };

            OrganizationResponse resp = null;
            for (var attempt = 1; ; attempt++)
            {
                try { resp = svc.Execute(request); break; }
                catch (Exception ex) when (attempt < 3 && (ex.Message.Contains("MaxConcurrent") || ex.Message.Contains("429") || ex.Message.Contains("TooManyRequests")))
                {
                    System.Threading.Thread.Sleep(TimeSpan.FromSeconds(5 * attempt));
                }
            }

            var v2 = resp.Results.Contains("responsev2") ? resp.Results["responsev2"] as Entity : null;
            var output = v2 != null && v2.Contains("predictionOutput") ? v2["predictionOutput"] as Entity : null;
            var status = v2 != null && v2.Contains("operationStatus") ? v2["operationStatus"] as string : null;
            if (output == null || (status != null && status != "Success"))
                throw new InvalidOperationException("AI Builder prompt returned no output" + (status != null ? $" ({status})" : string.Empty) + ".");
            return new ModelResponse
            {
                Content = StripFences(output.Contains("text") ? output["text"] as string : null),
                PromptTokens = ToInt(output, "promptTokens"),
                CompletionTokens = ToInt(output, "completionTokens"),
                Model = output.Contains("modelType") ? output["modelType"] as string : "ai-builder",
            };
        }

        private static int ToInt(Entity e, string key) => e.Contains(key) && e[key] != null ? Convert.ToInt32(e[key]) : 0;

        public static string StripFences(string s)
        {
            if (string.IsNullOrEmpty(s)) return s;
            s = s.Trim();
            if (s.StartsWith("```", StringComparison.Ordinal))
            {
                var nl = s.IndexOf('\n');
                s = nl >= 0 ? s.Substring(nl + 1) : s;
                if (s.EndsWith("```", StringComparison.Ordinal)) s = s.Substring(0, s.Length - 3);
            }
            // Some models wrap JSON in prose: keep the outermost object.
            var a = s.IndexOf('{');
            var b = s.LastIndexOf('}');
            return a > 0 && b > a ? s.Substring(a, b - a + 1).Trim() : s.Trim();
        }
    }
}
