using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Text;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Messages;
using Microsoft.Xrm.Sdk.Metadata;
using Microsoft.Xrm.Sdk.Query;
using Vox.Plugins.Core;

namespace Vox.Plugins.Services
{
    /// <summary>Back end for the onboarding wizard: discover sources, test the model, suggest topics, register capture steps.</summary>
    public sealed class SetupService
    {
        private readonly IOrganizationService _svc;
        private readonly ITracingService _trace;
        private readonly Func<string[], string> _token;

        public SetupService(IOrganizationService systemSvc, ITracingService trace, Func<string[], string> token)
        {
            _svc = systemSvc;
            _trace = trace;
            _token = token;
        }

        private static readonly Dictionary<string, string> DefaultHandlers = new Dictionary<string, string>
        {
            ["email"] = "email", ["phonecall"] = "phonecall", ["msdyn_ocliveworkitem"] = "liveworkitem", ["msdyn_ocvoicemail"] = "generic", ["adx_portalcomment"] = "generic",
            ["socialactivity"] = "generic", ["letter"] = "generic", ["fax"] = "generic", ["msfp_surveyresponse"] = "generic", ["campaignresponse"] = "generic",
        };
        private static readonly HashSet<string> OffByDefault = new HashSet<string>
        {
            "task", "appointment", "recurringappointmentmaster", "serviceappointment", "chat", "msdyn_copilottranscript", "msdyn_ocsession", "msdyn_ocoutboundmessage",
            "incidentresolution", "opportunityclose", "orderclose", "quoteclose", "bulkoperation", "campaignactivity", "untrackedemail", "msfp_surveyinvite", "msfp_alert",
            "msdyn_bookingalert", "adx_inviteredemption",
        };

        /// <summary>Every activity table (built-in, add-on and custom) with record counts and Vox defaults.</summary>
        public string Discover()
        {
            var meta = (RetrieveAllEntitiesResponse)_svc.Execute(new RetrieveAllEntitiesRequest { EntityFilters = EntityFilters.Entity, RetrieveAsIfPublished = false });
            var activities = meta.EntityMetadata.Where(e => e.IsActivity == true).ToList();
            var counts = CountsByType();
            var existing = _svc.RetrieveMultiple(new QueryExpression(Vox.ChannelSource) { ColumnSet = new ColumnSet("vox_tablelogicalname", "vox_isenabled") }).Entities
                .ToDictionary(e => e.GetAttributeValue<string>("vox_tablelogicalname"), e => e.GetAttributeValue<bool>("vox_isenabled"));

            var list = activities.Select(e =>
            {
                var n = -1; // Unknown counts must not suppress an explicitly selected backfill.
                if (counts != null) counts.TryGetValue(e.ObjectTypeCode ?? -1, out n);
                var name = e.LogicalName;
                var recommended = !OffByDefault.Contains(name) && (DefaultHandlers.ContainsKey(name) || e.IsCustomEntity == true);
                return (object)new Dictionary<string, object>
                {
                    ["table"] = name,
                    ["label"] = e.DisplayName?.UserLocalizedLabel?.Label ?? name,
                    ["typeCode"] = e.ObjectTypeCode ?? 0,
                    ["custom"] = e.IsCustomEntity == true,
                    ["records"] = n,
                    ["recommended"] = recommended,
                    ["enabled"] = existing.TryGetValue(name, out var en) ? en : recommended && n > 0,
                    ["handler"] = DefaultHandlers.TryGetValue(name, out var h) ? h : "generic",
                    ["channel"] = (int)ChannelMap.FromActivityType(name),
                };
            }).OrderByDescending(x => Convert.ToInt32(Json.Get(x, "records"))).ToList();

            var known = new[] { "msdyn_transcript", "msdyn_conversationrecord", "msdyn_sciconversation", "conversationtranscript", "msfp_questionresponse", "msdyn_customerfeedbacksurveyresponse" };
            var present = known.Where(k => meta.EntityMetadata.Any(e => e.LogicalName == k)).Cast<object>().ToList();
            var apps = new List<object>();
            if (meta.EntityMetadata.Any(e => e.LogicalName == "msdyn_ocliveworkitem")) apps.Add("Contact Center");
            if (meta.EntityMetadata.Any(e => e.LogicalName == "incident")) apps.Add("Customer Service");
            if (meta.EntityMetadata.Any(e => e.LogicalName == "opportunity")) apps.Add("Sales");
            if (meta.EntityMetadata.Any(e => e.LogicalName == "msdyn_sciconversation")) apps.Add("Sales conversation intelligence");
            if (meta.EntityMetadata.Any(e => e.LogicalName.StartsWith("msfp_"))) apps.Add("Customer Voice");
            if (meta.EntityMetadata.Any(e => e.LogicalName == "msdynmkt_journey")) apps.Add("Customer Insights – Journeys");

            // VoxCopilot add-on: the generic AI Builder prompt, if installed.
            Dictionary<string, object> prompt = null;
            try
            {
                var pq = new QueryExpression("msdyn_aimodel") { ColumnSet = new ColumnSet("msdyn_name"), TopCount = 1 };
                pq.Criteria.AddCondition("msdyn_name", ConditionOperator.Equal, "Vox Generic JSON");
                var p = _svc.RetrieveMultiple(pq).Entities.FirstOrDefault();
                if (p != null) prompt = new Dictionary<string, object> { ["id"] = p.Id.ToString("D"), ["name"] = p.GetAttributeValue<string>("msdyn_name") };
            }
            catch (Exception ex) { _trace.Trace("AI Builder not available: " + ex.Message); }

            return Json.Serialize(new Dictionary<string, object> { ["sources"] = list, ["transcriptTables"] = present, ["apps"] = apps, ["aiBuilderPrompt"] = prompt });
        }

        private Dictionary<int, int> CountsByType()
        {
            var fetch = "<fetch aggregate='true'><entity name='activitypointer'><attribute name='activityid' aggregate='count' alias='n'/><attribute name='activitytypecode' groupby='true' alias='t'/></entity></fetch>";
            var map = new Dictionary<int, int>();
            try
            {
                foreach (var e in _svc.RetrieveMultiple(new FetchExpression(fetch)).Entities)
                {
                    var t = e.GetAttributeValue<AliasedValue>("t")?.Value;
                    var n = e.GetAttributeValue<AliasedValue>("n")?.Value;
                    var code = t is OptionSetValue o ? o.Value : t is int value ? value : -1;
                    if (code <= 0) return null;
                    if (n is int i) map[code] = i;
                }
            }
            catch (Exception ex)
            {
                _trace.Trace("Activity count unavailable: " + ex.Message);
                return null;
            }
            return map;
        }

        public string TestModel(string endpoint, string deployment, string apiKey, string authMode)
        {
            var sw = Stopwatch.StartNew();
            try
            {
                var cfg = new ModelConfig { Endpoint = endpoint, Deployment = deployment, MaxTokens = 200, ReasoningEffort = "minimal" };
                if (string.Equals(authMode, "aibuilder", StringComparison.OrdinalIgnoreCase))
                {
                    cfg.Provider = "aibuilder";
                    cfg.AiBuilderModelId = Guid.Parse(deployment);
                }
                else if (string.Equals(authMode, "managedidentity", StringComparison.OrdinalIgnoreCase)) cfg.BearerToken = _token?.Invoke(new[] { "https://cognitiveservices.azure.com/.default" });
                else cfg.ApiKey = !string.IsNullOrEmpty(apiKey) ? apiKey : ExistingKey(endpoint, deployment);

                var r = LlmClient.Complete(_svc, cfg, "Reply with JSON.", "Return {\"ok\":true}", null);
                return Json.Serialize(new Dictionary<string, object> { ["ok"] = Json.TryParse(r.Content ?? string.Empty, out _), ["model"] = r.Model, ["latencyMs"] = (int)sw.ElapsedMilliseconds, ["message"] = "Connected." });
            }
            catch (Exception ex)
            {
                return Json.Serialize(new Dictionary<string, object> { ["ok"] = false, ["latencyMs"] = (int)sw.ElapsedMilliseconds, ["message"] = ex.Message });
            }
        }

        private string ExistingKey(string endpoint, string deployment)
        {
            var origin = FoundryClient.Origin(endpoint);
            var q = new QueryExpression(Vox.AiModel) { ColumnSet = new ColumnSet("vox_apikey"), TopCount = 1 };
            q.Criteria.AddCondition("vox_endpoint", ConditionOperator.In, origin, origin + "/");
            q.Criteria.AddCondition("vox_isenabled", ConditionOperator.Equal, true);
            q.Criteria.AddCondition("vox_authmode", ConditionOperator.Equal, "apikey");
            q.Criteria.AddCondition("vox_deployment", ConditionOperator.Equal, deployment);
            return _svc.RetrieveMultiple(q).Entities.FirstOrDefault()?.GetAttributeValue<string>("vox_apikey");
        }

        /// <summary>Samples recent customer conversations and asks the model for a taxonomy (merged with the industry template).</summary>
        public string SuggestTopics(string industry, string companyDescription, string templateJson, int sampleSize)
        {
            sampleSize = Math.Max(20, Math.Min(sampleSize <= 0 ? 150 : sampleSize, 250));
            var samples = new List<string>();
            var capture = new CaptureService(_svc, _trace);
            foreach (var table in new[] { "email", "phonecall", "msdyn_ocliveworkitem", "adx_portalcomment" })
            {
                if (!capture.IsEnabled(table)) continue;
                try
                {
                    var q = new QueryExpression(table) { ColumnSet = new ColumnSet("subject", "description"), TopCount = sampleSize / 2 };
                    q.AddOrder("createdon", OrderType.Descending);
                    foreach (var e in _svc.RetrieveMultiple(q).Entities)
                    {
                        var text = TextNormalizer.StripQuotedHistory(TextNormalizer.HtmlToText(e.GetAttributeValue<string>("description"))).Replace("[vox-sample]", string.Empty);
                        var line = $"{e.GetAttributeValue<string>("subject")}: {text}".Replace("\n", " ");
                        if (line.Length > 15) samples.Add(line.Length > 300 ? line.Substring(0, 300) : line);
                    }
                }
                catch (Exception ex) { _trace.Trace($"{table}: {ex.Message}"); }
                if (samples.Count >= sampleSize) break;
            }
            if (samples.Count == 0) throw new InvalidPluginExecutionException("No samples available from enabled sources. Start with an industry template.");
            var rnd = new Random(42);
            var picked = samples.OrderBy(_ => rnd.Next()).Take(sampleSize).ToList();

            var user = new StringBuilder();
            user.Append($"Industry: {industry}\nCompany: {companyDescription}\n\nIndustry starter template (JSON, may be empty):\n{templateJson}\n\n");
            user.Append($"Sample of {picked.Count} recent customer conversations (subject: text):\n");
            foreach (var s in picked) user.Append("- ").Append(s).Append('\n');

            var model = ModelResolver.Load(_svc, Vox.PurposeReasoning, _token);
            var cfg = AskService.Clone(model.Config, 6000, "low");
            var r = LlmClient.Complete(_svc, cfg, Prompts.SuggestTopicsSystem, user.ToString(), Json.Parse(Prompts.SuggestTopicsSchema));
            var parsed = Json.Parse(r.Content);
            if (parsed is Dictionary<string, object> d) d["sampleSize"] = picked.Count;
            return Json.Serialize(parsed);
        }

        /// <summary>Register missing optional steps. Disabled sources are gated by CaptureService.</summary>
        public int SyncCaptureSteps()
        {
            var typeQ = new QueryExpression("plugintype") { ColumnSet = new ColumnSet("plugintypeid") };
            typeQ.Criteria.AddCondition("typename", ConditionOperator.Equal, "Vox.Plugins.Steps.CaptureActivity");
            var type = _svc.RetrieveMultiple(typeQ).Entities.FirstOrDefault() ?? throw new InvalidPluginExecutionException("CaptureActivity plug-in type not registered.");

            var sources = _svc.RetrieveMultiple(new QueryExpression(Vox.ChannelSource) { ColumnSet = new ColumnSet("vox_tablelogicalname", "vox_isenabled") }).Entities;
            var changed = 0;
            foreach (var s in sources)
            {
                var table = s.GetAttributeValue<string>("vox_tablelogicalname");
                var enabled = s.GetAttributeValue<bool>("vox_isenabled");
                foreach (var message in new[] { "Create", "Update" })
                {
                    var name = $"Vox: {message} of {table}";
                    var existing = FindStep(name, type.Id);
                    if (enabled && existing == null)
                    {
                        var msgId = MessageId(message);
                        var filterId = FilterId(msgId, table);
                        if (filterId == Guid.Empty) continue;
                        var step = new Entity("sdkmessageprocessingstep")
                        {
                            ["name"] = name, ["stage"] = new OptionSetValue(40), ["mode"] = new OptionSetValue(1), ["rank"] = 10,
                            ["supporteddeployment"] = new OptionSetValue(0), ["asyncautodelete"] = true,
                            ["sdkmessageid"] = new EntityReference("sdkmessage", msgId), ["sdkmessagefilterid"] = new EntityReference("sdkmessagefilter", filterId),
                            ["plugintypeid"] = type.ToEntityReference(),
                        };
                        if (message == "Update") step["filteringattributes"] = table == "msdyn_ocliveworkitem" ? "statecode" : "description,subject,statecode,regardingobjectid";
                        var req = new Microsoft.Xrm.Sdk.Messages.CreateRequest { Target = step };
                        // Optional tables vary by environment. A managed solution cannot accept new steps.
                        // Leave these environment-specific registrations in the default solution.
                        _svc.Execute(req);
                        changed++;
                    }
                }
            }
            return changed;
        }

        private Entity FindStep(string name, Guid typeId)
        {
            var q = new QueryExpression("sdkmessageprocessingstep") { ColumnSet = new ColumnSet(false), TopCount = 1 };
            q.Criteria.AddCondition("name", ConditionOperator.Equal, name);
            q.Criteria.AddCondition("eventhandler", ConditionOperator.Equal, typeId);
            return _svc.RetrieveMultiple(q).Entities.FirstOrDefault();
        }

        private Guid MessageId(string name)
        {
            var q = new QueryExpression("sdkmessage") { ColumnSet = new ColumnSet(false), TopCount = 1 };
            q.Criteria.AddCondition("name", ConditionOperator.Equal, name);
            return _svc.RetrieveMultiple(q).Entities.First().Id;
        }

        private Guid FilterId(Guid messageId, string table)
        {
            var q = new QueryExpression("sdkmessagefilter") { ColumnSet = new ColumnSet(false), TopCount = 1 };
            q.Criteria.AddCondition("sdkmessageid", ConditionOperator.Equal, messageId);
            q.Criteria.AddCondition("primaryobjecttypecode", ConditionOperator.Equal, table);
            return _svc.RetrieveMultiple(q).Entities.FirstOrDefault()?.Id ?? Guid.Empty;
        }
    }
}
