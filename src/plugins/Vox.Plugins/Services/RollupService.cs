using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Messages;
using Microsoft.Xrm.Sdk.Query;

namespace Vox.Plugins.Services
{
    /// <summary>
    /// Pre-computed totals for fast dashboards at scale. A day is always recomputed in full from its insights
    /// (idempotent), so concurrent or repeated refreshes are safe.
    ///  • vox_metricdaily     date × topic × channel × customer type
    ///  • vox_metricdimension date × location (dimension slot 1) × topic
    ///  • vox_phrasedaily     date × topic × phrase/friction
    ///  • vox_metricinterval  15-minute bucket × topic × channel (last 35 days, for live views)
    /// Totals are organisation-owned (cached aggregates); conversation-level detail stays security-trimmed.
    /// </summary>
    public sealed class RollupService
    {
        private readonly IOrganizationService _svc;
        private readonly ITracingService _trace;

        public RollupService(IOrganizationService systemSvc, ITracingService trace)
        {
            _svc = systemSvc;
            _trace = trace;
        }

        private sealed class Row
        {
            public Guid Id; public DateTime Started; public Guid? Topic; public int? Channel; public string CustomerType; public string City;
            public bool Repeat; public double? Sentiment; public int? Effort; public double? Churn; public int? Duration; public int? Wait; public bool Inbound;
            public string Phrases; public Guid? Customer;
        }

        /// <summary>Recomputes days with insights changed since the watermark. Stops after ~90s; call again while "remaining" > 0.</summary>
        public Dictionary<string, object> RefreshChanged(DateTime? sinceOverride = null)
        {
            var started = DateTime.UtcNow;
            var cfg = Config();
            var since = sinceOverride ?? cfg?.GetAttributeValue<DateTime?>("vox_rollupwatermark") ?? new DateTime(2000, 1, 1);
            var q = new QueryExpression(Vox.Insight) { ColumnSet = new ColumnSet("vox_startedon", "modifiedon"), PageInfo = new PagingInfo { Count = 5000, PageNumber = 1 } };
            q.Criteria.AddCondition("modifiedon", ConditionOperator.GreaterThan, since);
            q.Criteria.AddCondition("vox_startedon", ConditionOperator.NotNull);
            // day -> (earliest change, latest change)
            var days = new Dictionary<DateTime, (DateTime first, DateTime last)>();
            while (true)
            {
                var page = _svc.RetrieveMultiple(q);
                foreach (var e in page.Entities)
                {
                    var d = e.GetAttributeValue<DateTime>("vox_startedon").Date;
                    var m = e.GetAttributeValue<DateTime>("modifiedon");
                    days[d] = days.TryGetValue(d, out var x) ? (m < x.first ? m : x.first, m > x.last ? m : x.last) : (m, m);
                }
                if (!page.MoreRecords) break;
                q.PageInfo.PageNumber++;
                q.PageInfo.PagingCookie = page.PagingCookie;
            }

            // Process in order of earliest pending change so the watermark can advance safely after each day.
            var ordered = days.OrderBy(kv => kv.Value.first).ToList();
            var watermark = since;
            var done = 0;
            foreach (var kv in ordered)
            {
                if ((DateTime.UtcNow - started).TotalSeconds > 90) break;
                RecomputeDay(kv.Key);
                done++;
                var next = done < ordered.Count ? ordered[done].Value.first.AddTicks(-1) : ordered.Max(o => o.Value.last);
                if (next > watermark) watermark = next;
            }
            var remaining = ordered.Count - done;
            if (cfg != null && watermark > since) _svc.Update(new Entity(Vox.Configuration, cfg.Id) { ["vox_rollupwatermark"] = watermark });
            return new Dictionary<string, object> { ["daysProcessed"] = done, ["remaining"] = remaining, ["watermark"] = watermark.ToString("o") };
        }

        /// <summary>Recomputes an explicit date range, newest first, within ~90s. Returns nextTo (exclusive) while days remain.</summary>
        public Dictionary<string, object> RefreshRange(DateTime from, DateTime to)
        {
            var started = DateTime.UtcNow;
            var day = to.Date.AddDays(-1);
            var done = 0;
            while (day >= from.Date && (DateTime.UtcNow - started).TotalSeconds < 90)
            {
                RecomputeDay(day);
                done++;
                day = day.AddDays(-1);
            }
            var remaining = day >= from.Date ? (int)(day - from.Date).TotalDays + 1 : 0;
            return new Dictionary<string, object> { ["daysProcessed"] = done, ["remaining"] = remaining, ["nextTo"] = day.AddDays(1).ToString("yyyy-MM-dd") };
        }

        /// <summary>Recompute the day only if it hasn't been recomputed in the last few minutes (debounce for the analysis trigger).</summary>
        public void RecomputeDayDebounced(DateTime day, TimeSpan window)
        {
            var q = new QueryExpression("vox_metricdaily") { ColumnSet = new ColumnSet(false), TopCount = 1 };
            q.Criteria.AddCondition("vox_date", ConditionOperator.On, day.Date);
            q.Criteria.AddCondition("modifiedon", ConditionOperator.GreaterThan, DateTime.UtcNow - window);
            if (_svc.RetrieveMultiple(q).Entities.Count > 0) return;
            RecomputeDay(day);
        }

        public void RecomputeDay(DateTime day)
        {
            var from = DateTime.SpecifyKind(day.Date, DateTimeKind.Utc);
            var to = from.AddDays(1);
            var rows = LoadDay(from, to);
            var date = from.ToString("yyyy-MM-dd");
            var desired = new Dictionary<string, Entity>();

            // date × topic × channel × customer type
            foreach (var g in rows.GroupBy(r => new { r.Topic, r.Channel, r.CustomerType }))
            {
                var key = $"{date}|{g.Key.Topic?.ToString("N") ?? "-"}|{g.Key.Channel?.ToString() ?? "-"}|{g.Key.CustomerType ?? "-"}";
                var e = Measures(new Entity("vox_metricdaily"), g.ToList(), true);
                e["vox_key"] = key;
                e["vox_date"] = from;
                if (g.Key.Topic.HasValue) e["vox_topic"] = new EntityReference(Vox.Topic, g.Key.Topic.Value);
                if (g.Key.Channel.HasValue) e["vox_channel"] = new OptionSetValue(g.Key.Channel.Value);
                e["vox_customertype"] = g.Key.CustomerType;
                e["vox_issuecount"] = 0;
                desired[$"vox_metricdaily|{key}"] = e;
            }

            // date × location × topic
            var cityDim = CityDimension();
            if (cityDim.HasValue)
            {
                foreach (var g in rows.Where(r => !string.IsNullOrEmpty(r.City)).GroupBy(r => new { r.City, r.Topic }))
                {
                    var key = $"{date}|city|{g.Key.City}|{g.Key.Topic?.ToString("N") ?? "-"}";
                    if (key.Length > 400) continue;
                    var list = g.ToList();
                    var e = new Entity("vox_metricdimension")
                    {
                        ["vox_key"] = key, ["vox_date"] = from, ["vox_dimension"] = new EntityReference(Vox.Dimension, cityDim.Value), ["vox_value"] = g.Key.City,
                        ["vox_volume"] = list.Count, ["vox_customers"] = list.Select(r => r.Customer).Where(c => c.HasValue).Distinct().Count(),
                        ["vox_repeatcount"] = list.Count(r => r.Repeat),
                        ["vox_sentimentsum"] = list.Where(r => r.Sentiment.HasValue).Sum(r => r.Sentiment.Value),
                        ["vox_sentimentcount"] = list.Count(r => r.Sentiment.HasValue),
                        ["vox_negativecount"] = list.Count(r => r.Sentiment <= -0.15),
                        ["vox_effortsum"] = list.Where(r => r.Effort.HasValue).Sum(r => r.Effort.Value),
                        ["vox_effortcount"] = list.Count(r => r.Effort.HasValue),
                        ["vox_churnriskcount"] = list.Count(r => (r.Churn ?? 0) >= 0.6),
                    };
                    if (g.Key.Topic.HasValue) e["vox_topic"] = new EntityReference(Vox.Topic, g.Key.Topic.Value);
                    desired[$"vox_metricdimension|{key}"] = e;
                }
            }

            // date × topic × phrase (top 40 per topic per day)
            foreach (var t in rows.GroupBy(r => r.Topic))
            {
                var counts = t.SelectMany(r => (r.Phrases ?? string.Empty).Split(';').Select(p => p.Trim().ToLowerInvariant()).Where(p => p.Length > 1).Distinct().Select(p => new { p, r }))
                    .GroupBy(x => x.p).OrderByDescending(g => g.Count()).Take(40);
                foreach (var g in counts)
                {
                    var key = $"{date}|{t.Key?.ToString("N") ?? "-"}|phrase|{g.Key}";
                    if (key.Length > 400) continue;
                    desired[$"vox_phrasedaily|{key}"] = PhraseRow(key, from, t.Key, g.Key, "phrase", g.Count(), g.Sum(x => x.r.Sentiment ?? 0), g.Select(x => x.r.Customer).Distinct().Count());
                }
            }

            // date × topic × friction
            foreach (var f in Frictions(from, to, rows.ToDictionary(r => r.Id)).GroupBy(x => new { x.Topic, x.Name }).Where(g => g.Key.Name != null))
            {
                var key = $"{date}|{f.Key.Topic?.ToString("N") ?? "-"}|friction|{f.Key.Name}";
                if (key.Length > 400) continue;
                desired[$"vox_phrasedaily|{key}"] = PhraseRow(key, from, f.Key.Topic, f.Key.Name, "friction", f.Count(), 0, f.Select(x => x.Customer).Distinct().Count());
            }

            // 15-minute buckets (recent days only)
            if (from > DateTime.UtcNow.AddDays(-35))
            {
                foreach (var g in rows.GroupBy(r => new { Bucket = Bucket(r.Started), r.Topic, r.Channel }))
                {
                    var key = $"{g.Key.Bucket:yyyy-MM-ddTHH:mm}|{g.Key.Topic?.ToString("N") ?? "-"}|{g.Key.Channel?.ToString() ?? "-"}";
                    var list = g.ToList();
                    var e = new Entity("vox_metricinterval")
                    {
                        ["vox_key"] = key, ["vox_bucketstart"] = g.Key.Bucket, ["vox_volume"] = list.Count,
                        ["vox_waitsecondssum"] = list.Sum(r => r.Wait ?? 0), ["vox_durationsecondssum"] = list.Sum(r => r.Duration ?? 0),
                        ["vox_sentimentsum"] = list.Where(r => r.Sentiment.HasValue).Sum(r => r.Sentiment.Value), ["vox_sentimentcount"] = list.Count(r => r.Sentiment.HasValue),
                    };
                    if (g.Key.Topic.HasValue) e["vox_topic"] = new EntityReference(Vox.Topic, g.Key.Topic.Value);
                    if (g.Key.Channel.HasValue) e["vox_channel"] = new OptionSetValue(g.Key.Channel.Value);
                    desired[$"vox_metricinterval|{key}"] = e;
                }
            }

            Apply(from, to, desired);
        }

        private static DateTime Bucket(DateTime t) => new DateTime(t.Year, t.Month, t.Day, t.Hour, t.Minute / 15 * 15, 0, DateTimeKind.Utc);

        private static Entity PhraseRow(string key, DateTime date, Guid? topic, string text, string kind, int count, double sentSum, int customers)
        {
            var e = new Entity("vox_phrasedaily")
            {
                ["vox_key"] = key, ["vox_date"] = date, ["vox_phrase"] = text.Length > 200 ? text.Substring(0, 200) : text, ["vox_kind"] = kind,
                ["vox_count"] = count, ["vox_sentimentsum"] = sentSum, ["vox_customers"] = customers,
            };
            if (topic.HasValue) e["vox_topic"] = new EntityReference(Vox.Topic, topic.Value);
            return e;
        }

        private static Entity Measures(Entity e, List<Row> list, bool full)
        {
            e["vox_volume"] = list.Count;
            e["vox_customers"] = list.Select(r => r.Customer).Where(c => c.HasValue).Distinct().Count();
            e["vox_repeatcount"] = list.Count(r => r.Repeat);
            e["vox_sentimentsum"] = list.Where(r => r.Sentiment.HasValue).Sum(r => r.Sentiment.Value);
            e["vox_sentimentcount"] = list.Count(r => r.Sentiment.HasValue);
            e["vox_negativecount"] = list.Count(r => r.Sentiment <= -0.15);
            e["vox_positivecount"] = list.Count(r => r.Sentiment >= 0.15);
            e["vox_effortsum"] = list.Where(r => r.Effort.HasValue).Sum(r => r.Effort.Value);
            e["vox_effortcount"] = list.Count(r => r.Effort.HasValue);
            e["vox_churnriskcount"] = list.Count(r => (r.Churn ?? 0) >= 0.6);
            e["vox_durationsecondssum"] = list.Sum(r => r.Duration ?? 0);
            e["vox_durationcount"] = list.Count(r => r.Duration.HasValue);
            e["vox_waitsecondssum"] = list.Sum(r => r.Wait ?? 0);
            e["vox_inboundcount"] = list.Count(r => r.Inbound);
            e["vox_frictioncount"] = 0;
            return e;
        }

        private List<Row> LoadDay(DateTime from, DateTime to)
        {
            var q = new QueryExpression(Vox.Insight)
            {
                ColumnSet = new ColumnSet("vox_startedon", "vox_primarytopic", "vox_channel", "vox_dim01", "vox_dim03", "vox_isrepeat", "vox_sentiment", "vox_effort",
                    "vox_churnrisk", "vox_durationseconds", "vox_waitseconds", "vox_direction", "vox_keyphrases", "vox_contact", "vox_account"),
                PageInfo = new PagingInfo { Count = 5000, PageNumber = 1 },
            };
            q.Criteria.AddCondition("vox_status", ConditionOperator.Equal, Vox.Analysed);
            q.Criteria.AddCondition("vox_startedon", ConditionOperator.GreaterEqual, from);
            q.Criteria.AddCondition("vox_startedon", ConditionOperator.LessThan, to);
            var list = new List<Row>();
            while (true)
            {
                var page = _svc.RetrieveMultiple(q);
                list.AddRange(page.Entities.Select(e => new Row
                {
                    Id = e.Id,
                    Started = e.GetAttributeValue<DateTime>("vox_startedon"),
                    Topic = e.GetAttributeValue<EntityReference>("vox_primarytopic")?.Id,
                    Channel = e.GetAttributeValue<OptionSetValue>("vox_channel")?.Value,
                    City = e.GetAttributeValue<string>("vox_dim01"),
                    CustomerType = e.GetAttributeValue<string>("vox_dim03"),
                    Repeat = e.GetAttributeValue<bool>("vox_isrepeat"),
                    Sentiment = (double?)e.GetAttributeValue<decimal?>("vox_sentiment"),
                    Effort = e.GetAttributeValue<int?>("vox_effort"),
                    Churn = (double?)e.GetAttributeValue<decimal?>("vox_churnrisk"),
                    Duration = e.GetAttributeValue<int?>("vox_durationseconds"),
                    Wait = e.GetAttributeValue<int?>("vox_waitseconds"),
                    Inbound = e.GetAttributeValue<OptionSetValue>("vox_direction")?.Value == Vox.Inbound,
                    Phrases = e.GetAttributeValue<string>("vox_keyphrases"),
                    Customer = e.GetAttributeValue<EntityReference>("vox_contact")?.Id ?? e.GetAttributeValue<EntityReference>("vox_account")?.Id,
                }));
                if (!page.MoreRecords) break;
                q.PageInfo.PageNumber++;
                q.PageInfo.PagingCookie = page.PagingCookie;
            }
            return list;
        }

        private sealed class FrictionRow { public Guid? Topic; public string Name; public Guid? Customer; }

        private IEnumerable<FrictionRow> Frictions(DateTime from, DateTime to, Dictionary<Guid, Row> byId)
        {
            var q = new QueryExpression(Vox.Signal) { ColumnSet = new ColumnSet("vox_name", "vox_conversationinsight", "vox_topic"), PageInfo = new PagingInfo { Count = 5000, PageNumber = 1 } };
            q.Criteria.AddCondition("vox_type", ConditionOperator.Equal, 586200000); // Friction
            q.Criteria.AddCondition("vox_occurredon", ConditionOperator.GreaterEqual, from);
            q.Criteria.AddCondition("vox_occurredon", ConditionOperator.LessThan, to);
            var res = new List<FrictionRow>();
            while (true)
            {
                var page = _svc.RetrieveMultiple(q);
                foreach (var e in page.Entities)
                {
                    var insight = e.GetAttributeValue<EntityReference>("vox_conversationinsight")?.Id;
                    byId.TryGetValue(insight ?? Guid.Empty, out var row);
                    res.Add(new FrictionRow { Topic = e.GetAttributeValue<EntityReference>("vox_topic")?.Id ?? row?.Topic, Name = e.GetAttributeValue<string>("vox_name"), Customer = row?.Customer ?? insight });
                }
                if (!page.MoreRecords) break;
                q.PageInfo.PageNumber++;
                q.PageInfo.PagingCookie = page.PagingCookie;
            }
            return res;
        }

        /// <summary>Upserts desired rows by alternate key and deletes rows for the day that no longer exist.</summary>
        private void Apply(DateTime from, DateTime to, Dictionary<string, Entity> desired)
        {
            var existing = new Dictionary<string, (string entity, Guid id)>();
            foreach (var (entity, dateField) in new[] { ("vox_metricdaily", "vox_date"), ("vox_metricdimension", "vox_date"), ("vox_phrasedaily", "vox_date"), ("vox_metricinterval", "vox_bucketstart") })
            {
                var q = new QueryExpression(entity) { ColumnSet = new ColumnSet("vox_key"), PageInfo = new PagingInfo { Count = 5000, PageNumber = 1 } };
                q.Criteria.AddCondition(dateField, ConditionOperator.GreaterEqual, from);
                q.Criteria.AddCondition(dateField, ConditionOperator.LessThan, to);
                while (true)
                {
                    var page = _svc.RetrieveMultiple(q);
                    foreach (var e in page.Entities) existing[$"{entity}|{e.GetAttributeValue<string>("vox_key")}"] = (entity, e.Id);
                    if (!page.MoreRecords) break;
                    q.PageInfo.PageNumber++;
                    q.PageInfo.PagingCookie = page.PagingCookie;
                }
            }

            var requests = new List<OrganizationRequest>();
            foreach (var kv in desired)
            {
                var e = kv.Value;
                var target = new Entity(e.LogicalName, "vox_key", e["vox_key"]);
                foreach (var a in e.Attributes) if (a.Key != "vox_key") target[a.Key] = a.Value;
                requests.Add(new UpsertRequest { Target = target });
            }
            foreach (var kv in existing.Where(x => !desired.ContainsKey(x.Key)))
                requests.Add(new DeleteRequest { Target = new EntityReference(kv.Value.entity, kv.Value.id) });

            for (var i = 0; i < requests.Count; i += 200)
            {
                var batch = new ExecuteMultipleRequest
                {
                    Settings = new ExecuteMultipleSettings { ContinueOnError = true, ReturnResponses = false },
                    Requests = new OrganizationRequestCollection(),
                };
                batch.Requests.AddRange(requests.Skip(i).Take(200));
                var resp = (ExecuteMultipleResponse)_svc.Execute(batch);
                if (resp.IsFaulted) foreach (var f in resp.Responses.Where(r => r.Fault != null).Take(3)) _trace.Trace("Rollup write fault: " + f.Fault.Message);
            }
        }

        private Entity Config()
        {
            var q = new QueryExpression(Vox.Configuration) { ColumnSet = new ColumnSet("vox_rollupwatermark"), TopCount = 1 };
            q.Criteria.AddCondition("statecode", ConditionOperator.Equal, 0);
            return _svc.RetrieveMultiple(q).Entities.FirstOrDefault();
        }

        private Guid? CityDimension()
        {
            var q = new QueryExpression(Vox.Dimension) { ColumnSet = new ColumnSet(false), TopCount = 1 };
            q.Criteria.AddCondition("vox_slot", ConditionOperator.Equal, 1);
            return _svc.RetrieveMultiple(q).Entities.FirstOrDefault()?.Id;
        }
    }
}
