using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Vox.Plugins.Core;

namespace Vox.Plugins.Services
{
    /// <summary>
    /// Analyses one Conversation Insight: reads the conversation text in place from the source activity,
    /// builds context (customer history, case, taxonomy), calls the configured model and writes the results
    /// (insight fields, topics, signals) and refreshes the related Issue.
    /// </summary>
    public sealed class AnalysisService
    {
        private const int MaxConversationChars = 14000;
        private readonly IOrganizationService _svc;
        private readonly ITracingService _trace;
        private readonly Func<string[], string> _acquireToken;

        public AnalysisService(IOrganizationService svc, ITracingService trace, Func<string[], string> acquireToken)
        {
            _svc = svc;
            _trace = trace;
            _acquireToken = acquireToken;
        }

        public void Analyse(Guid insightId)
        {
            var insight = _svc.Retrieve(Vox.Insight, insightId, new ColumnSet(true));
            if (insight.GetAttributeValue<OptionSetValue>("vox_status")?.Value != Vox.Pending) return;
            SetStatus(insightId, Vox.Processing, null);

            try
            {
                var text = BuildConversation(insight);
                if (string.IsNullOrWhiteSpace(text) || text.Length < 15)
                {
                    SetStatus(insightId, Vox.Skipped, "No customer text to analyse");
                    return;
                }

                var topics = ActiveTopics();
                var hash = Hash("decisions-v2|" + text + "|" + string.Join(",", topics.Select(t => t.Id)));
                if (hash == insight.GetAttributeValue<string>("vox_contenthash") && insight.GetAttributeValue<DateTime?>("vox_analysedon") != null)
                {
                    SetStatus(insightId, Vox.Analysed, null);
                    _trace.Trace("Unchanged content; skipped model call");
                    return;
                }

                var config = Configuration();
                var prompt = LoadPrompt();
                var model = LoadModel(Vox.PurposeFast);
                if (DecisionEvidence.Extend(prompt.Schema)) {
                    prompt.System += DecisionEvidence.Instructions;
                    prompt.Version += ".decisions2";
                }
                var values = Context(insight, config, topics);
                values["conversation"] = text;

                var response = LlmClient.Complete(_svc, model.Config, prompt.System, Template.Fill(prompt.User, values), prompt.Schema);
                var result = AnalysisResult.FromJson(response.Content, new HashSet<string>(topics.Select(t => t.Id.ToString("D"))));

                foreach (var signal in result.Signals)
                    if (!DecisionEvidence.Supported(signal.Quote, text)) signal.Quote = null;
                var reported = result.Signals.Any(s => (s.Type == AnalysisResult.Repeat || s.Type == AnalysisResult.Chasing) && s.Quote != null);
                result.IsRepeat = reported;
                WriteResults(insight, result, DecisionEvidence.Extract(response.Content, text, reported), hash, $"{model.Name}|{response.Model}|{prompt.Version}|{response.PromptTokens}+{response.CompletionTokens}");
                RefreshIssue(insight.GetAttributeValue<EntityReference>("vox_issue"));
                _trace.Trace($"Analysed {insightId}");
                try
                {
                    var day = insight.GetAttributeValue<DateTime?>("vox_startedon");
                    if (day.HasValue) new RollupService(_svc, _trace).RecomputeDayDebounced(day.Value, TimeSpan.FromMinutes(3));
                }
                catch (Exception rex) { _trace.Trace("Rollup refresh skipped: " + rex.Message); }
            }
            catch (Exception ex)
            {
                _trace.Trace(ex.ToString());
                SetStatus(insightId, Vox.Error, ex.Message);
            }
        }

        // ───────────── conversation text (read in place, never stored) ─────────────

        private string BuildConversation(Entity insight)
        {
            var type = insight.GetAttributeValue<string>("vox_activitytypecode");
            var key = insight.GetAttributeValue<string>("vox_activityid") ?? string.Empty;
            var thread = insight.GetAttributeValue<string>("vox_threadkey");

            if (type == "email")
            {
                var sb = new StringBuilder();
                foreach (var e in ThreadEmails(thread, key))
                {
                    var who = e.GetAttributeValue<bool>("directioncode") ? "Agent" : "Customer";
                    var body = TextNormalizer.StripQuotedHistory(TextNormalizer.HtmlToText(e.GetAttributeValue<string>("description")));
                    sb.Append(who).Append(" (").Append((e.GetAttributeValue<DateTime?>("actualstart") ?? e.GetAttributeValue<DateTime>("createdon")).ToString("yyyy-MM-dd")).Append("): ")
                      .Append(Clean(body)).Append("\n\n");
                }
                return TextNormalizer.Truncate(sb.ToString().Trim(), MaxConversationChars);
            }

            var id = IdFromKey(key);
            if (type == "msdyn_ocliveworkitem")
            {
                var transcript = ContactCenterTranscript(id);
                if (!string.IsNullOrWhiteSpace(transcript)) return transcript;
            }

            var src = _svc.Retrieve(type, id, new ColumnSet(true));
            var parts = new[]
            {
                src.GetAttributeValue<string>("subject"),
                TextNormalizer.HtmlToText(src.GetAttributeValue<string>("description")),
                src.GetAttributeValue<string>("msdyn_voicemailpreview"),
                src.GetAttributeValue<string>("msdyn_conversationsummaryfield"),
            };
            return TextNormalizer.Truncate(Clean(string.Join("\n", parts.Where(p => !string.IsNullOrWhiteSpace(p)))), MaxConversationChars);
        }

        private IEnumerable<Entity> ThreadEmails(string thread, string key)
        {
            var cols = new ColumnSet("description", "directioncode", "actualstart", "createdon", "subject", "parentactivityid");
            var q = new QueryExpression("email") { ColumnSet = cols };
            q.AddOrder("createdon", OrderType.Ascending);
            if (thread == null)
            {
                q.Criteria.AddCondition("activityid", ConditionOperator.Equal, IdFromKey(key));
                return _svc.RetrieveMultiple(q).Entities;
            }
            if (thread.StartsWith("ci:", StringComparison.Ordinal))
            {
                q.Criteria.AddCondition("conversationindex", ConditionOperator.Like, thread.Substring(3) + "%");
                return _svc.RetrieveMultiple(q).Entities;
            }
            if (thread.StartsWith("case:", StringComparison.Ordinal))
            {
                var parts = thread.Split(new[] { ':' }, 3);
                q.Criteria.AddCondition("regardingobjectid", ConditionOperator.Equal, Guid.Parse(parts[1]));
                return _svc.RetrieveMultiple(q).Entities.Where(e => EmailThread.NormalizeSubject(e.GetAttributeValue<string>("subject")) == parts[2]).ToList();
            }
            if (thread.StartsWith("root:", StringComparison.Ordinal))
            {
                // Walk the reply tree breadth-first from the root.
                var result = new List<Entity>();
                var frontier = new List<Guid> { Guid.Parse(thread.Substring(5)) };
                var seen = new HashSet<Guid>();
                while (frontier.Count > 0 && result.Count < 100)
                {
                    var next = new List<Guid>();
                    foreach (var id in frontier)
                    {
                        if (!seen.Add(id)) continue;
                        result.Add(_svc.Retrieve("email", id, cols));
                        var cq = new QueryExpression("email") { ColumnSet = new ColumnSet(false) };
                        cq.Criteria.AddCondition("parentactivityid", ConditionOperator.Equal, id);
                        next.AddRange(_svc.RetrieveMultiple(cq).Entities.Select(c => c.Id));
                    }
                    frontier = next;
                }
                return result.OrderBy(e => e.GetAttributeValue<DateTime>("createdon")).ToList();
            }
            q.Criteria.AddCondition("activityid", ConditionOperator.Equal, IdFromKey(key));
            return _svc.RetrieveMultiple(q).Entities;
        }

        private string ContactCenterTranscript(Guid liveWorkItemId)
        {
            var q = new QueryExpression("msdyn_transcript") { ColumnSet = new ColumnSet("msdyn_transcriptid") };
            q.Criteria.AddCondition("msdyn_liveworkitemidid", ConditionOperator.Equal, liveWorkItemId);
            var tr = _svc.RetrieveMultiple(q).Entities.FirstOrDefault();
            if (tr == null) return null;
            var nq = new QueryExpression("annotation") { ColumnSet = new ColumnSet("documentbody") };
            nq.Criteria.AddCondition("objectid", ConditionOperator.Equal, tr.Id);
            var note = _svc.RetrieveMultiple(nq).Entities.FirstOrDefault();
            var body = note?.GetAttributeValue<string>("documentbody");
            if (string.IsNullOrEmpty(body)) return null;
            var json = Encoding.UTF8.GetString(Convert.FromBase64String(body));
            return TranscriptParser.ToPlainText(TranscriptParser.Parse(json), MaxConversationChars);
        }

        /// <summary>Removes Vox sample-data tags and collapses whitespace.</summary>
        private static string Clean(string s) => (s ?? string.Empty).Replace("[vox-sample]", string.Empty).Trim();

        private static Guid IdFromKey(string key)
        {
            var i = key.LastIndexOf(':');
            return Guid.TryParse(i >= 0 ? key.Substring(i + 1) : key, out var g) ? g : Guid.Empty;
        }

        // ───────────── context ─────────────

        private sealed class TopicRow { public Guid Id; public string Name; public string Description; public string Parent; }

        private List<TopicRow> ActiveTopics()
        {
            var q = new QueryExpression(Vox.Topic) { ColumnSet = new ColumnSet("vox_name", "vox_description", "vox_parenttopic") };
            q.Criteria.AddCondition("vox_status", ConditionOperator.Equal, Vox.TopicActive);
            q.AddOrder("vox_sortorder", OrderType.Ascending);
            return _svc.RetrieveMultiple(q).Entities.Select(e => new TopicRow
            {
                Id = e.Id,
                Name = e.GetAttributeValue<string>("vox_name"),
                Description = e.GetAttributeValue<string>("vox_description"),
                Parent = e.GetAttributeValue<EntityReference>("vox_parenttopic")?.Name,
            }).ToList();
        }

        private Entity Configuration()
        {
            var q = new QueryExpression(Vox.Configuration) { ColumnSet = new ColumnSet(true), TopCount = 1 };
            q.Criteria.AddCondition("statecode", ConditionOperator.Equal, 0);
            return _svc.RetrieveMultiple(q).Entities.FirstOrDefault() ?? new Entity(Vox.Configuration);
        }

        private Dictionary<string, string> Context(Entity insight, Entity config, List<TopicRow> topics)
        {
            var repeatDays = config.GetAttributeValue<int?>("vox_repeatwindowdays") ?? 14;
            var started = insight.GetAttributeValue<DateTime?>("vox_startedon") ?? DateTime.UtcNow;
            var values = new Dictionary<string, string>
            {
                ["channel"] = insight.FormattedValues.Contains("vox_channel") ? insight.FormattedValues["vox_channel"] : insight.GetAttributeValue<OptionSetValue>("vox_channel")?.Value.ToString(),
                ["direction"] = insight.FormattedValues.Contains("vox_direction") ? insight.FormattedValues["vox_direction"] : null,
                ["startedOn"] = started.ToString("yyyy-MM-dd HH:mm") + " UTC",
                ["customerType"] = insight.GetAttributeValue<EntityReference>("vox_account") != null ? "Business customer" : insight.GetAttributeValue<EntityReference>("vox_contact") != null ? "Consumer" : "Unknown",
                ["segment"] = string.Join(", ", Enumerable.Range(1, 12).Select(i => insight.GetAttributeValue<string>($"vox_dim{i:00}")).Where(v => !string.IsNullOrWhiteSpace(v))),
                ["repeatWindowDays"] = repeatDays.ToString(),
                ["taxonomy"] = string.Join("\n", topics.Select(t => $"{t.Id:D} | {(t.Parent != null ? t.Parent + " > " : string.Empty)}{t.Name} | {t.Description}")),
            };

            var caseRef = insight.GetAttributeValue<EntityReference>("vox_case");
            if (caseRef != null)
            {
                var c = _svc.Retrieve("incident", caseRef.Id, new ColumnSet("title", "description"));
                values["caseTitle"] = c.GetAttributeValue<string>("title") + " — " + TextNormalizer.Truncate(Clean(c.GetAttributeValue<string>("description")), 500);
            }

            var contact = insight.GetAttributeValue<EntityReference>("vox_contact");
            if (contact != null)
            {
                var q = new QueryExpression(Vox.Insight) { ColumnSet = new ColumnSet("vox_reason", "vox_startedon"), TopCount = 5 };
                q.Criteria.AddCondition("vox_contact", ConditionOperator.Equal, contact.Id);
                q.Criteria.AddCondition("vox_conversationinsightid", ConditionOperator.NotEqual, insight.Id);
                q.Criteria.AddCondition("vox_reason", ConditionOperator.NotNull);
                q.Criteria.AddCondition("vox_startedon", ConditionOperator.OnOrAfter, started.AddDays(-repeatDays));
                q.Criteria.AddCondition("vox_startedon", ConditionOperator.OnOrBefore, started);
                q.AddOrder("vox_startedon", OrderType.Descending);
                values["recentReasons"] = string.Join("; ", _svc.RetrieveMultiple(q).Entities.Select(e => $"{e.GetAttributeValue<string>("vox_reason")} ({e.GetAttributeValue<DateTime>("vox_startedon"):yyyy-MM-dd})"));
            }
            return values;
        }

        // ───────────── prompt & model ─────────────

        private sealed class Prompt { public string System; public string User; public object Schema; public string Version; }

        private Prompt LoadPrompt()
        {
            var q = new QueryExpression(Vox.Prompt) { ColumnSet = new ColumnSet("vox_systemprompt", "vox_userprompt", "vox_outputschema", "vox_version"), TopCount = 1 };
            q.Criteria.AddCondition("vox_key", ConditionOperator.Equal, "conversation-analysis");
            q.Criteria.AddCondition("vox_isactive", ConditionOperator.Equal, true);
            q.AddOrder("vox_version", OrderType.Descending);
            var row = _svc.RetrieveMultiple(q).Entities.FirstOrDefault();
            if (row == null) throw new InvalidOperationException("No active 'conversation-analysis' prompt template. Run Vox onboarding or import default prompts.");
            return new Prompt
            {
                System = row.GetAttributeValue<string>("vox_systemprompt"),
                User = row.GetAttributeValue<string>("vox_userprompt"),
                Schema = string.IsNullOrWhiteSpace(row.GetAttributeValue<string>("vox_outputschema")) ? null : Json.Parse(row.GetAttributeValue<string>("vox_outputschema")),
                Version = "v" + row.GetAttributeValue<int?>("vox_version"),
            };
        }

        private sealed class Model { public string Name; public ModelConfig Config; }

        private Model LoadModel(int purpose)
        {
            var m = ModelResolver.Load(_svc, purpose, _acquireToken);
            return new Model { Name = m.Name, Config = m.Config };
        }

        // ───────────── writing results ─────────────

        private void WriteResults(Entity insight, AnalysisResult r, string evidence, string hash, string version)
        {
            var update = new Entity(Vox.Insight, insight.Id)
            {
                ["vox_summary"] = r.Summary,
                ["vox_reason"] = r.ReasonForContact,
                ["vox_outcome"] = new OptionSetValue(r.Outcome),
                ["vox_sentiment"] = (decimal)Math.Round(r.Sentiment, 2),
                ["vox_sentimentstart"] = (decimal)Math.Round(r.SentimentStart, 2),
                ["vox_sentimentend"] = (decimal)Math.Round(r.SentimentEnd, 2),
                ["vox_sentimentlabel"] = new OptionSetValue(r.SentimentLabel),
                ["vox_effort"] = r.Effort,
                ["vox_churnrisk"] = (decimal)Math.Round(r.ChurnRisk, 2),
                ["vox_isrepeat"] = r.IsRepeat,
                ["vox_analysisjson"] = evidence,
                ["vox_keyphrases"] = string.Join("; ", r.KeyPhrases),
                ["vox_primarytopic"] = r.PrimaryTopicId != null ? new EntityReference(Vox.Topic, Guid.Parse(r.PrimaryTopicId)) : null,
                ["vox_contenthash"] = hash,
                ["vox_modelversion"] = version.Length > 200 ? version.Substring(0, 200) : version,
                ["vox_analysedon"] = DateTime.UtcNow,
                ["vox_status"] = new OptionSetValue(Vox.Analysed),
                ["vox_statusreason"] = r.UnmatchedTopicSuggestion != null ? "Suggested new topic: " + r.UnmatchedTopicSuggestion : null,
            };

            _owner = insight.GetAttributeValue<EntityReference>("ownerid");
            DeleteChildren(Vox.ConversationTopic, insight.Id);
            DeleteChildren(Vox.Signal, insight.Id);

            var when = insight.GetAttributeValue<DateTime?>("vox_startedon");
            if (r.PrimaryTopicId != null) CreateTopicLink(insight.Id, r.PrimaryTopicId, true);
            foreach (var t in r.SecondaryTopicIds) CreateTopicLink(insight.Id, t, false);
            foreach (var s in r.Signals)
            {
                var sig = new Entity(Vox.Signal)
                {
                    ["vox_name"] = string.IsNullOrWhiteSpace(s.Name) ? "Signal" : s.Name,
                    ["vox_conversationinsight"] = insight.ToEntityReference(),
                    ["vox_type"] = new OptionSetValue(s.Type),
                    ["vox_subject"] = s.Subject,
                    ["vox_quote"] = s.Quote,
                    ["vox_occurredon"] = when,
                };
                if (insight.Contains("ownerid")) sig["ownerid"] = insight.GetAttributeValue<EntityReference>("ownerid");
                if (s.Polarity.HasValue) sig["vox_polarity"] = (decimal)Math.Round(Math.Max(-1, Math.Min(1, s.Polarity.Value)), 2);
                if (r.PrimaryTopicId != null) sig["vox_topic"] = new EntityReference(Vox.Topic, Guid.Parse(r.PrimaryTopicId));
                _svc.Create(sig);
            }
            _svc.Update(update);
        }

        private EntityReference _owner;

        private void CreateTopicLink(Guid insightId, string topicId, bool primary) =>
            _svc.Create(new Entity(Vox.ConversationTopic)
            {
                ["ownerid"] = _owner,
                ["vox_name"] = primary ? "Primary" : "Secondary",
                ["vox_conversationinsight"] = new EntityReference(Vox.Insight, insightId),
                ["vox_topic"] = new EntityReference(Vox.Topic, Guid.Parse(topicId)),
                ["vox_isprimary"] = primary,
                ["vox_confidence"] = primary ? 1m : 0.5m,
            });

        private void DeleteChildren(string entity, Guid insightId)
        {
            var q = new QueryExpression(entity) { ColumnSet = new ColumnSet(false) };
            q.Criteria.AddCondition("vox_conversationinsight", ConditionOperator.Equal, insightId);
            foreach (var e in _svc.RetrieveMultiple(q).Entities) _svc.Delete(entity, e.Id);
        }

        /// <summary>Recomputes issue counters: contacts, customer-initiated contacts, channels, path, repeat flag, primary topic.</summary>
        public void RefreshIssue(EntityReference issueRef)
        {
            if (issueRef == null) return;
            var q = new QueryExpression(Vox.Insight) { ColumnSet = new ColumnSet("vox_startedon", "vox_channel", "vox_direction", "vox_primarytopic", "vox_outcome", "vox_reason") };
            q.Criteria.AddCondition("vox_issue", ConditionOperator.Equal, issueRef.Id);
            q.AddOrder("vox_startedon", OrderType.Ascending);
            var rows = _svc.RetrieveMultiple(q).Entities;
            if (rows.Count == 0) return;

            var inbound = rows.Where(r => r.GetAttributeValue<OptionSetValue>("vox_direction")?.Value == Vox.Inbound).ToList();
            var channels = rows.Select(r => r.FormattedValues.Contains("vox_channel") ? r.FormattedValues["vox_channel"] : r.GetAttributeValue<OptionSetValue>("vox_channel")?.Value.ToString()).Where(c => c != null).ToList();
            var path = new List<string>();
            foreach (var c in channels) if (path.Count == 0 || path[path.Count - 1] != c) path.Add(c);
            var first = rows.First();
            var last = rows.Last();

            var issue = new Entity(Vox.Issue, issueRef.Id)
            {
                ["vox_contactcount"] = rows.Count,
                ["vox_inboundcount"] = inbound.Count,
                ["vox_channelcount"] = channels.Distinct().Count(),
                ["vox_channelpath"] = string.Join(" → ", path).Length > 500 ? string.Join(" → ", path).Substring(0, 500) : string.Join(" → ", path),
                ["vox_firstcontact"] = first.GetAttributeValue<DateTime?>("vox_startedon"),
                ["vox_lastcontact"] = last.GetAttributeValue<DateTime?>("vox_startedon"),
                ["vox_isrepeat"] = inbound.Count > 1,
                ["vox_primarytopic"] = rows.Select(r => r.GetAttributeValue<EntityReference>("vox_primarytopic")).FirstOrDefault(t => t != null),
                ["vox_outcome"] = last.GetAttributeValue<OptionSetValue>("vox_outcome"),
                ["vox_summary"] = first.GetAttributeValue<string>("vox_reason"),
            };
            _svc.Update(issue);

            // Every customer-initiated contact after the first in an issue is a repeat contact.
            foreach (var r in inbound.Skip(1))
                _svc.Update(new Entity(Vox.Insight, r.Id) { ["vox_isrepeat"] = true });
        }

        private void SetStatus(Guid id, int status, string reason) =>
            _svc.Update(new Entity(Vox.Insight, id)
            {
                ["vox_status"] = new OptionSetValue(status),
                ["vox_statusreason"] = reason == null ? null : (reason.Length > 4000 ? reason.Substring(0, 4000) : reason),
            });

        private static string Hash(string s)
        {
            using (var sha = SHA256.Create())
                return Convert.ToBase64String(sha.ComputeHash(Encoding.UTF8.GetBytes(s)));
        }
    }
}
