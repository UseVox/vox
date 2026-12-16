using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Vox.Plugins.Core;

namespace Vox.Plugins.Services
{
    /// <summary>Filters shared by the Code App, Ask Vox and explanations (JSON from the app's filter bar).</summary>
    public sealed class InsightFilters
    {
        public DateTime From { get; set; } = DateTime.UtcNow.AddDays(-30);
        public DateTime To { get; set; } = DateTime.UtcNow;
        public List<int> Channels { get; set; } = new List<int>();
        public List<Guid> TopicIds { get; set; } = new List<Guid>();
        public bool Unclassified { get; set; }
        public List<string> Cities { get; set; } = new List<string>();
        public List<string> CustomerTypes { get; set; } = new List<string>();
        public string Sentiment { get; set; } // negative | neutral | positive
        public bool RepeatOnly { get; set; }

        public static InsightFilters FromJson(string json)
        {
            var f = new InsightFilters();
            if (string.IsNullOrWhiteSpace(json) || !Json.TryParse(json, out var o)) return f;
            if (DateTime.TryParse(Json.Str(o, "from"), null, System.Globalization.DateTimeStyles.AdjustToUniversal, out var from)) f.From = from;
            if (DateTime.TryParse(Json.Str(o, "to"), null, System.Globalization.DateTimeStyles.AdjustToUniversal, out var to)) f.To = to;
            f.Channels = Json.Arr(Json.Get(o, "channels")).OfType<double>().Select(d => (int)d).ToList();
            f.Unclassified = Json.Arr(Json.Get(o, "topicIds")).OfType<string>().Contains("unclassified");
            f.TopicIds = Json.Arr(Json.Get(o, "topicIds")).OfType<string>().Select(s => Guid.TryParse(s, out var g) ? g : Guid.Empty).Where(g => g != Guid.Empty).ToList();
            f.Cities = Json.Arr(Json.Get(o, "cities")).OfType<string>().ToList();
            f.CustomerTypes = Json.Arr(Json.Get(o, "customerTypes")).OfType<string>().ToList();
            f.Sentiment = Json.Str(o, "sentiment");
            f.RepeatOnly = Json.Bool(o, "repeatOnly") ?? false;
            return f;
        }

        public string Describe()
        {
            var parts = new List<string> { QuestionScope.Period(From, To) };
            if (Channels.Count > 0) parts.Add($"{Channels.Count} channel(s)");
            if (Unclassified) parts.Add("unclassified");
            if (TopicIds.Count > 0) parts.Add($"{TopicIds.Count} topic(s)");
            if (Cities.Count > 0) parts.Add("cities: " + string.Join(", ", Cities));
            if (CustomerTypes.Count > 0) parts.Add("customer types: " + string.Join(", ", CustomerTypes));
            if (!string.IsNullOrEmpty(Sentiment)) parts.Add(Sentiment + " sentiment");
            if (RepeatOnly) parts.Add("repeat contacts only");
            return string.Join("; ", parts);
        }
    }

    public sealed class InsightLite
    {
        public Guid Id;
        public long Version;
        public string Title;
        public string Reason;
        public string Phrases;
        public DateTime Started;
        public string Channel;
        public Guid? TopicId;
        public string TopicName;
        public double? Sentiment;
        public int? Effort;
        public bool Repeat;
        public string City;
        public string CustomerType;
        public double? Churn;
        public int? Duration;
    }

    /// <summary>
    /// Reads Conversation Insights with filters. Callers pass the INITIATING USER's service so Dataverse
    /// security decides which conversations the AI may see.
    /// </summary>
    public static class InsightQuery
    {
        public static List<InsightLite> Load(IOrganizationService userSvc, InsightFilters f, int max = 5000, IEnumerable<Guid> topicIdsIncludingChildren = null, Action<InsightLite> consume = null)
        {
            var q = new QueryExpression(Vox.Insight)
            {
                ColumnSet = new ColumnSet("versionnumber", "vox_name", "vox_reason", "vox_keyphrases", "vox_startedon", "vox_channel", "vox_primarytopic", "vox_sentiment",
                    "vox_effort", "vox_isrepeat", "vox_dim01", "vox_dim03", "vox_churnrisk", "vox_durationseconds"),
                PageInfo = new PagingInfo { Count = 5000, PageNumber = 1 },
            };
            q.Criteria.AddCondition("vox_status", ConditionOperator.Equal, Vox.Analysed);
            q.Criteria.AddCondition("vox_startedon", ConditionOperator.GreaterEqual, f.From);
            q.Criteria.AddCondition("vox_startedon", ConditionOperator.LessThan, f.To);
            if (f.Channels.Count > 0) q.Criteria.AddCondition("vox_channel", ConditionOperator.In, f.Channels.Cast<object>().ToArray());
            var topics = (topicIdsIncludingChildren ?? f.TopicIds).ToList();
            if (topics.Count > 0 || f.Unclassified)
            {
                var match = q.Criteria.AddFilter(LogicalOperator.Or);
                if (topics.Count > 0) match.AddCondition("vox_primarytopic", ConditionOperator.In, topics.Cast<object>().ToArray());
                if (f.Unclassified) match.AddCondition("vox_primarytopic", ConditionOperator.Null);
            }
            if (f.Cities.Count > 0) q.Criteria.AddCondition("vox_dim01", ConditionOperator.In, f.Cities.Cast<object>().ToArray());
            if (f.CustomerTypes.Count > 0) q.Criteria.AddCondition("vox_dim03", ConditionOperator.In, f.CustomerTypes.Cast<object>().ToArray());
            if (f.RepeatOnly) q.Criteria.AddCondition("vox_isrepeat", ConditionOperator.Equal, true);
            if (f.Sentiment == "negative") q.Criteria.AddCondition("vox_sentiment", ConditionOperator.LessEqual, -0.15m);
            else if (f.Sentiment == "positive") q.Criteria.AddCondition("vox_sentiment", ConditionOperator.GreaterEqual, 0.15m);
            else if (f.Sentiment == "neutral")
            {
                q.Criteria.AddCondition("vox_sentiment", ConditionOperator.GreaterThan, -0.15m);
                q.Criteria.AddCondition("vox_sentiment", ConditionOperator.LessThan, 0.15m);
            }
            q.AddOrder("vox_startedon", OrderType.Descending);

            q.AddOrder("vox_conversationinsightid", OrderType.Ascending);
            var result = new List<InsightLite>();
            while (true)
            {
                var page = userSvc.RetrieveMultiple(q);
                foreach (var e in page.Entities)
                {
                    var topic = e.GetAttributeValue<EntityReference>("vox_primarytopic");
                    var row = new InsightLite
                    {
                        Id = e.Id,
                        Version = e.GetAttributeValue<long>("versionnumber"),
                        Title = e.GetAttributeValue<string>("vox_name"),
                        Reason = e.GetAttributeValue<string>("vox_reason"),
                        Phrases = e.GetAttributeValue<string>("vox_keyphrases"),
                        Started = e.GetAttributeValue<DateTime>("vox_startedon"),
                        Channel = e.FormattedValues.Contains("vox_channel") ? e.FormattedValues["vox_channel"] : null,
                        TopicId = topic?.Id,
                        TopicName = topic?.Name,
                        Sentiment = (double?)e.GetAttributeValue<decimal?>("vox_sentiment"),
                        Effort = e.GetAttributeValue<int?>("vox_effort"),
                        Repeat = e.GetAttributeValue<bool>("vox_isrepeat"),
                        City = e.GetAttributeValue<string>("vox_dim01"),
                        CustomerType = e.GetAttributeValue<string>("vox_dim03"),
                        Churn = (double?)e.GetAttributeValue<decimal?>("vox_churnrisk"),
                        Duration = e.GetAttributeValue<int?>("vox_durationseconds"),
                    };
                    if (consume != null) consume(row); else result.Add(row);
                    if (result.Count >= max) return result;
                }
                if (!page.MoreRecords) return result;
                q.PageInfo.PageNumber++;
                q.PageInfo.PagingCookie = page.PagingCookie;
            }
        }

        /// <summary>Topic ids plus their child topic ids (filters on a parent topic include its subtopics).</summary>
        public static List<Guid> WithChildren(IOrganizationService svc, IEnumerable<Guid> topicIds)
        {
            var ids = topicIds.ToList();
            if (ids.Count == 0) return ids;
            var q = new QueryExpression(Vox.Topic) { ColumnSet = new ColumnSet(false) };
            q.Criteria.AddCondition("vox_parenttopic", ConditionOperator.In, ids.Cast<object>().ToArray());
            return ids.Concat(svc.RetrieveMultiple(q).Entities.Select(e => e.Id)).Distinct().ToList();
        }

        public static Dictionary<Guid, string> Summaries(IOrganizationService userSvc, IEnumerable<Guid> ids)
        {
            var list = ids.Distinct().ToList();
            var map = new Dictionary<Guid, string>();
            for (var i = 0; i < list.Count; i += 100)
            {
                var q = new QueryExpression(Vox.Insight) { ColumnSet = new ColumnSet("vox_summary") };
                q.Criteria.AddCondition("vox_conversationinsightid", ConditionOperator.In, list.Skip(i).Take(100).Cast<object>().ToArray());
                foreach (var e in userSvc.RetrieveMultiple(q).Entities) map[e.Id] = e.GetAttributeValue<string>("vox_summary");
            }
            return map;
        }

        /// <summary>Compact statistics block for prompts.</summary>
        public static string Stats(List<InsightLite> rows, int topN = 12)
        {
            if (rows.Count == 0) return "No conversations match.";
            string Avg(IEnumerable<double?> xs) { var v = xs.Where(x => x.HasValue).Select(x => x.Value).ToList(); return v.Count == 0 ? "n/a" : v.Average().ToString("0.00"); }
            string Group(Func<InsightLite, string> key, int n) => string.Join("; ", rows.GroupBy(r => key(r) ?? "Unknown").OrderByDescending(g => g.Count()).Take(n)
                .Select(g => $"{g.Key}: {g.Count()} ({100.0 * g.Count() / rows.Count:0}%, sentiment {Avg(g.Select(x => x.Sentiment))}, repeat {100.0 * g.Count(x => x.Repeat) / g.Count():0}%)"));
            var weeks = rows.GroupBy(r => r.Started.Date.AddDays(-(((int)r.Started.DayOfWeek + 6) % 7))).OrderBy(g => g.Key).Select(g => $"{g.Key:yyyy-MM-dd}: {g.Count()}");
            var phrases = rows.SelectMany(r => (r.Phrases ?? string.Empty).Split(';').Select(p => p.Trim()).Where(p => p.Length > 0)).GroupBy(p => p).OrderByDescending(g => g.Count()).Take(25).Select(g => $"{g.Key} ({g.Count()})");
            return
                $"Conversations: {rows.Count}; customers' average sentiment {Avg(rows.Select(r => r.Sentiment))} (−1..1); repeat contact rate {100.0 * rows.Count(r => r.Repeat) / rows.Count:0}%; average effort {Avg(rows.Select(r => (double?)r.Effort))} (1..5); high churn risk {rows.Count(r => (r.Churn ?? 0) >= 0.6)}.\n" +
                $"By topic: {Group(r => r.TopicName, topN)}\n" +
                $"By channel: {Group(r => r.Channel, 8)}\n" +
                $"By city: {Group(r => r.City, 10)}\n" +
                $"By customer type: {Group(r => r.CustomerType, 5)}\n" +
                $"Weekly volume: {string.Join(", ", weeks)}\n" +
                $"Most frequent customer phrases: {string.Join(", ", phrases)}";
        }
    }
}
