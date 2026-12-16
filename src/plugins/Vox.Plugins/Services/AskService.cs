using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Vox.Plugins.Core;

namespace Vox.Plugins.Services
{
    /// <summary>
    /// Ask Vox: natural-language Q&amp;A over Conversation Insights.
    /// 1) plan (question → period/topics/keywords), 2) retrieve AS THE USER (stats + relevant examples),
    /// 3) answer with citations. Only data the user can read in Dataverse is ever sent to the model.
    /// </summary>
    public sealed class AskService
    {
        private readonly IOrganizationService _system;
        private readonly IOrganizationService _user;
        private readonly ITracingService _trace;
        private readonly Func<string[], string> _token;

        public AskService(IOrganizationService system, IOrganizationService user, ITracingService trace, Func<string[], string> token)
        {
            _system = system;
            _user = user;
            _trace = trace;
            _token = token;
        }

        public string Ask(string question, string filtersJson, string historyJson)
        {
            if (string.IsNullOrWhiteSpace(question)) throw new InvalidPluginExecutionException("Ask a question.");
            var started = DateTime.UtcNow;
            var model = ModelResolver.Load(_system, Vox.PurposeReasoning, _token);
            var filters = InsightFilters.FromJson(filtersJson);
            var topics = Topics();

            // 1) Plan
            var planCfg = Clone(model.Config, 1200, "minimal");
            var dims = DimensionValues();
            var planUser = $"Question: {question}\nPrevious conversation (may be empty): {Truncate(historyJson, 1500)}\nUser's current filters: {filters.Describe()}\n" +
                           $"Customer types: {string.Join(", ", dims.Item1)}\nLocations: {string.Join(", ", dims.Item2)}\nTaxonomy (id | name):\n" +
                           string.Join("\n", topics.Select(t => $"{t.Key:D} | {t.Value}"));
            var planJson = LlmClient.Complete(_system, planCfg, Template.Fill(Prompts.AskPlanSystem, new Dictionary<string, string> { ["today"] = DateTime.UtcNow.ToString("yyyy-MM-dd") }), planUser, Json.Parse(Prompts.AskPlanSchema)).Content;
            var plan = Json.Parse(planJson);

            var hasTimePeriod = QuestionScope.HasTimePeriod(question);
            if (hasTimePeriod && DateTime.TryParse(Json.Str(plan, "from"), out var pf)) filters.From = DateTime.SpecifyKind(pf, DateTimeKind.Utc);
            if (hasTimePeriod && DateTime.TryParse(Json.Str(plan, "to"), out var pt)) filters.To = DateTime.SpecifyKind(pt, DateTimeKind.Utc).AddDays(1).AddTicks(-1) > DateTime.UtcNow ? DateTime.UtcNow : DateTime.SpecifyKind(pt, DateTimeKind.Utc).AddDays(1);
            var planTopics = Json.Arr(Json.Get(plan, "topicIds")).OfType<string>().Select(s => Guid.TryParse(s, out var g) ? g : Guid.Empty).Where(g => topics.ContainsKey(g) && QuestionScope.Mentions(question, topics[g])).Distinct().ToList();
            if (planTopics.Count > 0 && filters.TopicIds.Count == 0 && !filters.Unclassified) filters.TopicIds = planTopics;
            if (filters.CustomerTypes.Count == 0)
                filters.CustomerTypes = dims.Item1.Where(t => QuestionScope.Mentions(question, t)).ToList();
            if (filters.Cities.Count == 0)
                filters.Cities = dims.Item2.Where(c => QuestionScope.Mentions(question, c, exact: true)).ToList();
            var keywords = Json.Arr(Json.Get(plan, "keywords")).OfType<string>().Select(k => k.ToLowerInvariant()).Where(k => k.Length > 1).ToList();
            var compareTo = Json.Str(plan, "compareTo");

            // 2) Retrieve as the user
            var topicScope = InsightQuery.WithChildren(_system, filters.TopicIds);
            var population = new Population();
            InsightQuery.Load(_user, filters, topicIdsIncludingChildren:topicScope, consume:r=>population.Add(r,Score(r,keywords),30));
            var description = filters.Describe();
            string comparison = null;
            if (compareTo == "previous" || compareTo == "lastYear")
            {
                var len = filters.To - filters.From;
                var cf = InsightFilters.FromJson(filtersJson);
                cf.TopicIds = filters.TopicIds; cf.Cities = filters.Cities; cf.CustomerTypes = filters.CustomerTypes;
                cf.From = compareTo == "lastYear" ? filters.From.AddYears(-1) : filters.From - len;
                cf.To = compareTo == "lastYear" ? filters.To.AddYears(-1) : filters.From;
                var previous = new Population();
                InsightQuery.Load(_user, cf, topicIdsIncludingChildren:topicScope, consume:r=>previous.Add(r,0,0));
                comparison = $"Comparison period {QuestionScope.Period(cf.From, cf.To)}:\n" + previous.Describe();
            }

            var examples = population.Examples;
            var summaries = InsightQuery.Summaries(_user, examples.Select(e => e.Id));

            var sb = new StringBuilder();
            sb.Append("Question: ").Append(question).Append("\n\n");
            sb.Append("Scope: ").Append(description).Append("\n\n");
            sb.Append("Statistics for the retrieved conversations:\n").Append(population.Describe()).Append("\n\n");
            if (comparison != null) sb.Append(comparison).Append("\n\n");
            sb.Append("Example conversations:\n");
            for (var i = 0; i < examples.Count; i++)
            {
                var e = examples[i];
                summaries.TryGetValue(e.Id, out var summary);
                sb.Append($"[{i + 1}] {e.Started:yyyy-MM-dd} · {e.Channel} · {e.TopicName} · {e.City} · sentiment {e.Sentiment:0.00}{(e.Repeat ? " · repeat contact" : "")}: {e.Reason}. {summary}\n");
            }

            // 3) Answer
            var answerCfg = Clone(model.Config, 3000, model.Config.ReasoningEffort ?? "low");
            var answer = Json.Parse(LlmClient.Complete(_system, answerCfg, Prompts.AskAnswerSystem, sb.ToString(), Json.Parse(Prompts.AskAnswerSchema)).Content);

            var cited = Json.Arr(Json.Get(answer, "citations")).OfType<double>().Select(d => (int)d).Where(n => n >= 1 && n <= examples.Count).Distinct().ToList();
            // Include any [n] mentioned in the text even if the model forgot to list it.
            var text = Json.Str(answer, "answer") ?? string.Empty;
            foreach (System.Text.RegularExpressions.Match m in System.Text.RegularExpressions.Regex.Matches(text, @"\[(\d+)\]"))
                if (int.TryParse(m.Groups[1].Value, out var n) && n >= 1 && n <= examples.Count && !cited.Contains(n)) cited.Add(n);

            var result = new Dictionary<string, object>
            {
                ["answer"] = text,
                ["citations"] = cited.OrderBy(n => n).Select(n =>
                {
                    var e = examples[n - 1];
                    return (object)new Dictionary<string, object> { ["n"] = n, ["id"] = e.Id.ToString("D"), ["title"] = e.Reason ?? e.Title, ["date"] = e.Started.ToString("o"), ["channel"] = e.Channel, ["topic"] = e.TopicName };
                }).ToList(),
                ["followUps"] = Json.Arr(Json.Get(answer, "followUps")).OfType<string>().Take(3).Cast<object>().ToList(),
                ["scope"] = new Dictionary<string, object>
                {
                    ["from"] = filters.From.ToString("o"), ["to"] = filters.To.ToString("o"), ["description"] = description, ["conversations"] = population.Count,
                    ["restated"] = Json.Str(plan, "restatedQuestion"),
                },
                ["elapsedMs"] = (int)(DateTime.UtcNow - started).TotalMilliseconds,
            };
            return Json.Serialize(result);
        }

        private static int Score(InsightLite r, List<string> keywords)
        {
            if (keywords.Count == 0) return 0;
            var hay = ((r.Reason ?? string.Empty) + " " + (r.Phrases ?? string.Empty) + " " + (r.Title ?? string.Empty) + " " + (r.TopicName ?? string.Empty)).ToLowerInvariant();
            return keywords.Sum(k => hay.Contains(k) ? 3 : k.Split(' ').Count(w => w.Length > 3 && hay.Contains(w)));
        }

        /// <summary>Distinct customer types and locations seen in recent totals (for the planner).</summary>
        private Tuple<List<string>, List<string>> DimensionValues()
        {
            var types = new HashSet<string>();
            var cities = new HashSet<string>();
            var q = new QueryExpression("vox_metricdaily") { ColumnSet = new ColumnSet("vox_customertype"), TopCount = 2000 };
            q.Criteria.AddCondition("vox_date", ConditionOperator.LastXDays, 90);
            foreach (var e in _system.RetrieveMultiple(q).Entities) { var t = e.GetAttributeValue<string>("vox_customertype"); if (!string.IsNullOrEmpty(t)) types.Add(t); }
            var c = new QueryExpression("vox_metricdimension") { ColumnSet = new ColumnSet("vox_value"), TopCount = 2000 };
            c.Criteria.AddCondition("vox_date", ConditionOperator.LastXDays, 90);
            foreach (var e in _system.RetrieveMultiple(c).Entities) { var v = e.GetAttributeValue<string>("vox_value"); if (!string.IsNullOrEmpty(v)) cities.Add(v); }
            return Tuple.Create(types.ToList(), cities.Take(60).ToList());
        }

        private Dictionary<Guid, string> Topics()
        {
            var q = new QueryExpression(Vox.Topic) { ColumnSet = new ColumnSet("vox_name") };
            q.Criteria.AddCondition("vox_status", ConditionOperator.Equal, Vox.TopicActive);
            return _system.RetrieveMultiple(q).Entities.ToDictionary(e => e.Id, e => e.GetAttributeValue<string>("vox_name"));
        }

        internal static ModelConfig Clone(ModelConfig c, int maxTokens, string effort) => new ModelConfig
        {
            Endpoint = c.Endpoint, Deployment = c.Deployment, ApiKey = c.ApiKey, BearerToken = c.BearerToken, MaxTokens = maxTokens, Temperature = c.Temperature, ReasoningEffort = effort,
            Provider = c.Provider, AiBuilderModelId = c.AiBuilderModelId,
        };

        private static string Truncate(string s, int n) => string.IsNullOrEmpty(s) ? string.Empty : (s.Length <= n ? s : s.Substring(s.Length - n));
    }
}
