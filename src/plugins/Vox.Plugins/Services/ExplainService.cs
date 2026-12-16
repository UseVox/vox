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
    /// AI explanations shown on the dashboard: "what's driving the change in topic X" and "how to reduce repeat contacts for X".
    /// Retrieval runs as the user; results are cached in vox_narrative (per scope) for 12 hours.
    /// </summary>
    public sealed class ExplainService
    {
        private readonly IOrganizationService _system;
        private readonly IOrganizationService _user;
        private readonly Func<string[], string> _token;

        public ExplainService(IOrganizationService system, IOrganizationService user, Func<string[], string> token)
        {
            _system = system;
            _user = user;
            _token = token;
        }

        public string Explain(string kind, string topicId, string filtersJson, bool force)
        {
            if (!Guid.TryParse(topicId, out var topic)) throw new InvalidPluginExecutionException("TopicId is required.");
            var filters = InsightFilters.FromJson(filtersJson);
            filters.Unclassified = false;
            filters.TopicIds = new List<Guid> { topic };
            if (kind != "reduce-repeat" && kind != "topic-change") throw new InvalidPluginExecutionException("Unknown explanation kind.");
            var scope = InsightQuery.WithChildren(_system, filters.TopicIds);
            var fingerprint = new StringBuilder();
            var current = Read(filters, scope, kind == "reduce-repeat", 25, fingerprint);
            fingerprint.Append('|');
            var len = filters.To - filters.From;
            var prevF = InsightFilters.FromJson(filtersJson);
            prevF.Unclassified = false;
            prevF.From = filters.From - len;
            prevF.To = filters.From;
            var previous = Read(prevF, scope, false, 0, fingerprint);

            // Re-check visible records before reusing any summary or citations, including after role changes.
            var caller = _user.Execute(new OrganizationRequest("WhoAmI")).Results["UserId"];
            var visible = caller + "|" + fingerprint;
            var scopeKey = $"{kind}|{topic:N}|{Hash(filtersJson + "|" + visible)}";

            if (!force)
            {
                var q = new QueryExpression(Vox.Narrative) { ColumnSet = new ColumnSet("vox_text", "vox_generatedon"), TopCount = 1 };
                q.Criteria.AddCondition("vox_scopekey", ConditionOperator.Equal, scopeKey);
                q.Criteria.AddCondition("vox_generatedon", ConditionOperator.GreaterEqual, DateTime.UtcNow.AddHours(-12));
                q.AddOrder("vox_generatedon", OrderType.Descending);
                var cached = _system.RetrieveMultiple(q).Entities.FirstOrDefault();
                if (cached != null) return cached.GetAttributeValue<string>("vox_text");
            }

            var examples = current.Stats.Examples;
            if (kind == "reduce-repeat") examples = examples.Where(r => r.Repeat).ToList();
            var summaries = InsightQuery.Summaries(_user, examples.Select(e => e.Id));

            var sb = new StringBuilder();
            var topicName = current.Stats.Examples.FirstOrDefault()?.TopicName ?? _system.Retrieve(Vox.Topic, topic, new ColumnSet("vox_name")).GetAttributeValue<string>("vox_name");
            sb.Append($"Topic: {topicName}\nCurrent period {QuestionScope.Period(filters.From, filters.To)}:\n{current.Stats.Describe()}\n\n");
            sb.Append($"Comparison period {QuestionScope.Period(prevF.From, prevF.To)}:\n{previous.Stats.Describe()}\n\n");
            sb.Append("Phrases growing most vs comparison period: ").Append(string.Join(", ", GrowingPhrases(current, previous))).Append("\n\n");
            sb.Append(kind == "reduce-repeat" ? "Example repeat-contact conversations:\n" : "Example conversations (current period):\n");
            for (var i = 0; i < examples.Count; i++)
            {
                var e = examples[i];
                summaries.TryGetValue(e.Id, out var s);
                sb.Append($"[{i + 1}] {e.Started:yyyy-MM-dd} · {e.Channel} · {e.City}: {e.Reason}. {s}\n");
            }

            var model = ModelResolver.Load(_system, Vox.PurposeReasoning, _token);
            var cfg = AskService.Clone(model.Config, 3000, model.Config.ReasoningEffort ?? "low");
            var system = kind == "reduce-repeat" ? Prompts.ExplainRepeatSystem : Prompts.ExplainChangeSystem;
            var parsed = Json.Parse(LlmClient.Complete(_system, cfg, system, sb.ToString(), Json.Parse(Prompts.ExplainSchema)).Content);

            var items = Json.Arr(Json.Get(parsed, "items")).Select(it => (object)new Dictionary<string, object>
            {
                ["title"] = Json.Str(it, "title"),
                ["detail"] = Json.Str(it, "detail"),
                ["citations"] = Json.Arr(Json.Get(it, "citations")).OfType<double>().Select(d => (int)d).Where(n => n >= 1 && n <= examples.Count)
                    .Select(n => (object)new Dictionary<string, object> { ["n"] = n, ["id"] = examples[n - 1].Id.ToString("D"), ["title"] = examples[n - 1].Reason }).ToList(),
            }).ToList();

            var result = Json.Serialize(new Dictionary<string, object>
            {
                ["summary"] = Json.Str(parsed, "summary"),
                ["items"] = items,
                ["current"] = current.Stats.Count,
                ["previous"] = previous.Stats.Count,
                ["generatedOn"] = DateTime.UtcNow.ToString("o"),
                ["basedOn"] = examples.Count,
            });

            if (result.Length > 20000) return result;
            _system.Create(new Entity(Vox.Narrative)
            {
                ["vox_name"] = $"{(kind == "reduce-repeat" ? "Reduce repeat" : "Why")}: {topicName}",
                ["vox_scopekey"] = scopeKey,
                ["vox_topic"] = new EntityReference(Vox.Topic, topic),
                ["vox_kind"] = kind,
                ["vox_periodstart"] = filters.From,
                ["vox_periodend"] = filters.To,
                ["vox_text"] = result,
                ["vox_generatedon"] = DateTime.UtcNow,
            });
            return result;
        }

        private sealed class Period
        {
            public readonly Population Stats = new Population();
            public readonly Dictionary<string,int> Phrases = new Dictionary<string,int>(StringComparer.OrdinalIgnoreCase);
            public bool Overflow;
        }

        private Period Read(InsightFilters filters, List<Guid> scope, bool repeats, int limit, StringBuilder fingerprint)
        {
            var period = new Period();
            InsightQuery.Load(_user, filters, topicIdsIncludingChildren:scope, consume:r =>
            {
                period.Stats.Add(r, repeats && r.Repeat ? 1 : 0, limit);
                fingerprint.Append(r.Id.ToString("N")).Append(':').Append(r.Version).Append(',');
                if (fingerprint.Length > 65536)
                {
                    var digest = Hash(fingerprint.ToString());
                    fingerprint.Clear().Append(digest);
                }
                if (period.Overflow) return;
                foreach (var term in (r.Phrases ?? "").Split(';').Select(t=>t.Trim()).Where(t=>t.Length>0).Distinct(StringComparer.OrdinalIgnoreCase))
                {
                    if (period.Phrases.Count >= 20000) { period.Overflow = true; return; }
                    period.Phrases.TryGetValue(term, out var n);
                    period.Phrases[term] = n + 1;
                }
            });
            return period;
        }

        private static IEnumerable<string> GrowingPhrases(Period cur, Period prev)
        {
            if (cur.Overflow || prev.Overflow) return Array.Empty<string>();
            var c = cur.Phrases;
            var p0 = prev.Phrases;
            var ratio = cur.Stats.Count / (double)Math.Max(prev.Stats.Count, 1);
            return c.Where(kv => kv.Value >= 2).Select(kv => new { kv.Key, lift = (kv.Value + 1) / ((p0.TryGetValue(kv.Key, out var v) ? v : 0) * ratio + 1) })
                .OrderByDescending(x => x.lift).Take(15).Select(x => x.Key);
        }

        private static string Hash(string s)
        {
            using (var sha = SHA256.Create())
                return BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(s))).Replace("-", string.Empty);
        }
    }
}
