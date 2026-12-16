using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Vox.Plugins.Core;

namespace Vox.Plugins.Services
{
    /// <summary>
    /// Turns a source activity into (or refreshes) its Conversation Insight. Never copies conversation text:
    /// it links the insight to the activity, customer, account, case and issue, snapshots configured
    /// dimensions, and queues it for analysis (status Pending).
    /// </summary>
    public sealed class CaptureService
    {
        private readonly IOrganizationService _svc;
        private readonly ITracingService _trace;

        public CaptureService(IOrganizationService svc, ITracingService trace)
        {
            _svc = svc;
            _trace = trace;
        }

        public Guid? Capture(string entityName, Guid id)
        {
            if (!IsEnabled(entityName)) { _trace.Trace($"{entityName} capture disabled"); return null; }

            var src = _svc.Retrieve(entityName, id, new ColumnSet(true));
            if (entityName == "msdyn_ocliveworkitem" && src.GetAttributeValue<OptionSetValue>("statecode")?.Value != 1)
            {
                _trace.Trace("Conversation not closed yet; skipping");
                return null; // analysed once the conversation is closed
            }

            var key = SourceKey(entityName, src, out var threadKey);
            var existing = FindInsight(key);

            var insight = new Entity(Vox.Insight);
            if (existing != null) insight.Id = existing.Id;
            insight["vox_activityid"] = key;
            insight["vox_activitytypecode"] = entityName;
            insight["vox_lastactivityid"] = id.ToString("D");
            insight["vox_threadkey"] = threadKey;
            insight["vox_channel"] = new OptionSetValue((int)ChannelOf(entityName, src));
            insight["vox_direction"] = new OptionSetValue(DirectionOf(entityName, src));
            // Don't re-queue an insight that is already queued or being analysed (e.g. several emails of a thread captured together).
            var currentStatus = existing?.GetAttributeValue<OptionSetValue>("vox_status")?.Value;
            if (currentStatus != Vox.Pending && currentStatus != Vox.Processing) insight["vox_status"] = new OptionSetValue(Vox.Pending);

            var subject = src.GetAttributeValue<string>("subject") ?? src.GetAttributeValue<string>("msdyn_title") ?? entityName;
            insight["vox_name"] = Clip(System.Text.RegularExpressions.Regex.Replace(subject, @"^((re|fw|fwd|aw|wg|sv)\s*:\s*)+", "", System.Text.RegularExpressions.RegexOptions.IgnoreCase), 400);

            var started = src.GetAttributeValue<DateTime?>("actualstart") ?? src.GetAttributeValue<DateTime?>("createdon");
            var ended = src.GetAttributeValue<DateTime?>("actualend") ?? started;
            if (existing == null || existing.GetAttributeValue<DateTime?>("vox_startedon") == null || started < existing.GetAttributeValue<DateTime?>("vox_startedon"))
                insight["vox_startedon"] = started;
            if (existing == null || ended > existing.GetAttributeValue<DateTime?>("vox_endedon"))
                insight["vox_endedon"] = ended;

            var duration = DurationSeconds(entityName, src);
            if (duration.HasValue) insight["vox_durationseconds"] = duration.Value;
            if (entityName == "msdyn_ocliveworkitem")
            {
                var wait = src.GetAttributeValue<int?>("msdyn_conversationfirstwaittimeinseconds");
                if (wait.HasValue) insight["vox_waitseconds"] = wait.Value;
                var queue = src.GetAttributeValue<EntityReference>("msdyn_cdsqueueid");
                if (queue != null) insight["vox_queue"] = queue;
            }

            // Links: case / opportunity / customer / account
            var regarding = src.GetAttributeValue<EntityReference>("regardingobjectid");
            EntityReference caseRef = regarding?.LogicalName == "incident" ? regarding : null;
            EntityReference oppRef = regarding?.LogicalName == "opportunity" ? regarding : null;
            var customer = CustomerOf(entityName, src, regarding);
            Entity caseRow = null;
            if (caseRef != null)
            {
                caseRow = _svc.Retrieve("incident", caseRef.Id, new ColumnSet("title", "customerid", "caseorigincode", "casetypecode"));
                if (customer == null) customer = caseRow.GetAttributeValue<EntityReference>("customerid");
                insight["vox_case"] = caseRef;
            }
            if (oppRef != null) insight["vox_opportunity"] = oppRef;

            Entity customerRow = null;
            EntityReference accountRef = null;
            if (customer != null)
            {
                customerRow = _svc.Retrieve(customer.LogicalName, customer.Id, new ColumnSet(true));
                if (customer.LogicalName == "contact")
                {
                    insight["vox_contact"] = customer;
                    var parent = customerRow.GetAttributeValue<EntityReference>("parentcustomerid");
                    if (parent?.LogicalName == "account") accountRef = parent;
                }
                else if (customer.LogicalName == "account") accountRef = customer;
            }
            if (accountRef != null) insight["vox_account"] = accountRef;

            SnapshotDimensions(insight, customer, customerRow, accountRef, caseRow);

            var owner = src.GetAttributeValue<EntityReference>("ownerid");
            if (owner != null && existing == null) insight["ownerid"] = owner;

            if (caseRef != null) insight["vox_issue"] = EnsureCaseIssue(caseRow, customer, accountRef, owner);

            Guid insightId;
            if (existing == null) insightId = _svc.Create(insight);
            else { _svc.Update(insight); insightId = existing.Id; }
            _trace.Trace($"Insight {(existing == null ? "created" : "refreshed")}: {insightId} ({key})");
            return insightId;
        }

        /// <summary>
        /// Stable key for the conversation unit. Emails are grouped into threads using, in order:
        /// the Exchange conversation index, the parentactivityid reply chain, or (case, normalised subject).
        /// </summary>
        public string SourceKey(string entityName, Entity src, out string threadKey)
        {
            threadKey = null;
            if (entityName == "email")
            {
                var prefix = EmailThread.IndexPrefix(src.GetAttributeValue<string>("conversationindex"));
                if (prefix != null) threadKey = "ci:" + prefix;
                else if (src.GetAttributeValue<EntityReference>("parentactivityid") != null) threadKey = "root:" + ThreadRoot(src.Id).ToString("D");
                else
                {
                    var regarding = src.GetAttributeValue<EntityReference>("regardingobjectid");
                    var subject = EmailThread.NormalizeSubject(src.GetAttributeValue<string>("subject"));
                    if (regarding?.LogicalName == "incident" && subject.Length > 0) threadKey = "case:" + regarding.Id.ToString("D") + ":" + subject;
                }
                if (threadKey != null)
                {
                    if (threadKey.Length > 380) threadKey = threadKey.Substring(0, 380);
                    return "email:" + threadKey;
                }
            }
            return entityName + ":" + src.Id.ToString("D");
        }

        private Guid ThreadRoot(Guid emailId)
        {
            var current = emailId;
            for (var i = 0; i < 50; i++)
            {
                var e = _svc.Retrieve("email", current, new ColumnSet("parentactivityid"));
                var parent = e.GetAttributeValue<EntityReference>("parentactivityid");
                if (parent == null) return current;
                current = parent.Id;
            }
            return current;
        }

        private Entity FindInsight(string key)
        {
            var q = new QueryExpression(Vox.Insight) { ColumnSet = new ColumnSet("vox_startedon", "vox_endedon", "vox_status"), TopCount = 1 };
            q.Criteria.AddCondition("vox_activityid", ConditionOperator.Equal, key);
            return _svc.RetrieveMultiple(q).Entities.FirstOrDefault();
        }

        internal bool IsEnabled(string entityName)
        {
            // A fresh import installs steps before the administrator has approved any sources.
            var config = new QueryExpression(Vox.Configuration) { ColumnSet = new ColumnSet("vox_onboardingstate"), TopCount = 1 };
            config.Criteria.AddCondition("statecode", ConditionOperator.Equal, 0);
            var state = _svc.RetrieveMultiple(config).Entities.FirstOrDefault()?.GetAttributeValue<string>("vox_onboardingstate");
            if (state != "seeded" && state != "complete") return false;
            var q = new QueryExpression(Vox.ChannelSource) { ColumnSet = new ColumnSet("vox_tablelogicalname", "vox_isenabled") };
            var rows = _svc.RetrieveMultiple(q).Entities;
            if (rows.Count == 0) return state == "seeded" && Vox.DefaultSources.Contains(entityName);
            var row = rows.FirstOrDefault(r => string.Equals(r.GetAttributeValue<string>("vox_tablelogicalname"), entityName, StringComparison.OrdinalIgnoreCase));
            return row != null && row.GetAttributeValue<bool>("vox_isenabled");
        }

        private static VoxChannel ChannelOf(string entityName, Entity src)
        {
            if (entityName == "msdyn_ocliveworkitem")
            {
                var channels = src.GetAttributeValue<OptionSetValueCollection>("msdyn_channel");
                if (channels != null && channels.Count > 0) return ChannelMap.FromContactCenter(channels[0].Value);
                return VoxChannel.Chat;
            }
            if (entityName == "phonecall" && (src.GetAttributeValue<string>("subject") ?? string.Empty).StartsWith("Chat:", StringComparison.OrdinalIgnoreCase))
                return VoxChannel.Chat; // sample data and some integrations log chats as phone calls
            return ChannelMap.FromActivityType(entityName);
        }

        private static int DirectionOf(string entityName, Entity src)
        {
            if (src.Contains("directioncode")) return src.GetAttributeValue<bool>("directioncode") ? Vox.Outbound : Vox.Inbound;
            if (entityName == "msdyn_ocliveworkitem") return src.GetAttributeValue<bool>("msdyn_isoutbound") ? Vox.Outbound : Vox.Inbound;
            if (entityName == "adx_portalcomment") return src.GetAttributeValue<OptionSetValue>("adx_portalcommentdirectioncode")?.Value == 2 ? Vox.Outbound : Vox.Inbound;
            return Vox.Inbound;
        }

        private static int? DurationSeconds(string entityName, Entity src)
        {
            if (entityName == "msdyn_ocliveworkitem") return src.GetAttributeValue<int?>("msdyn_conversationhandletimeinseconds");
            var mins = src.GetAttributeValue<int?>("actualdurationminutes");
            return mins.HasValue ? mins * 60 : null;
        }

        private EntityReference CustomerOf(string entityName, Entity src, EntityReference regarding)
        {
            if (entityName == "msdyn_ocliveworkitem" || entityName == "msdyn_ocvoicemail")
            {
                var c = src.GetAttributeValue<EntityReference>("msdyn_customer");
                if (c != null) return c;
            }
            // Activity parties: the customer is the sender of inbound items, the recipient of outbound ones.
            var inbound = DirectionOf(entityName, src) == Vox.Inbound;
            var q = new QueryExpression("activityparty") { ColumnSet = new ColumnSet("partyid", "participationtypemask") };
            q.Criteria.AddCondition("activityid", ConditionOperator.Equal, src.Id);
            var parties = _svc.RetrieveMultiple(q).Entities
                .Select(p => new { Mask = p.GetAttributeValue<OptionSetValue>("participationtypemask")?.Value ?? 0, Party = p.GetAttributeValue<EntityReference>("partyid") })
                .Where(p => p.Party != null && (p.Party.LogicalName == "contact" || p.Party.LogicalName == "account"))
                .ToList();
            var preferred = inbound ? 1 : 2;
            var match = parties.FirstOrDefault(p => p.Mask == preferred) ?? parties.FirstOrDefault(p => p.Mask == 11) ?? parties.FirstOrDefault();
            if (match != null) return match.Party;
            if (regarding != null && (regarding.LogicalName == "contact" || regarding.LogicalName == "account")) return regarding;
            return null;
        }

        /// <summary>Copies configured dimension values (e.g. customer.address1_city) into vox_dim01..12 as point-in-time text.</summary>
        private void SnapshotDimensions(Entity insight, EntityReference customer, Entity customerRow, EntityReference accountRef, Entity caseRow)
        {
            var q = new QueryExpression(Vox.Dimension) { ColumnSet = new ColumnSet("vox_path", "vox_slot") };
            q.Criteria.AddCondition("vox_isenabled", ConditionOperator.Equal, true);
            var dims = _svc.RetrieveMultiple(q).Entities;
            if (dims.Count == 0) return;

            Entity accountRow = null;
            if (accountRef != null)
                accountRow = customer?.LogicalName == "account" ? customerRow : _svc.Retrieve("account", accountRef.Id, new ColumnSet(true));

            foreach (var d in dims)
            {
                var slot = d.GetAttributeValue<int?>("vox_slot");
                var path = d.GetAttributeValue<string>("vox_path");
                if (!slot.HasValue || slot < 1 || slot > 12 || string.IsNullOrWhiteSpace(path)) continue;
                var parts = path.Split(new[] { '.' }, 2);
                if (parts.Length != 2) continue;
                Entity row;
                switch (parts[0].ToLowerInvariant())
                {
                    case "customer": row = customerRow; break;
                    case "contact": row = customer?.LogicalName == "contact" ? customerRow : null; break;
                    case "account": row = accountRow; break;
                    case "case": row = caseRow; break;
                    default: row = null; break;
                }
                string value;
                if (parts[1] == "@type") value = customer == null ? null : customer.LogicalName == "contact" ? (accountRef != null ? "Business contact" : "Consumer") : "Account";
                else value = row == null ? null : Format(row, parts[1]);
                insight[$"vox_dim{slot:00}"] = Clip(value, 200);
            }
        }

        private static string Format(Entity row, string attr)
        {
            if (!row.Contains(attr)) return null;
            if (row.FormattedValues.Contains(attr)) return row.FormattedValues[attr];
            var v = row[attr];
            switch (v)
            {
                case EntityReference r: return r.Name;
                case OptionSetValue o: return o.Value.ToString();
                case Money m: return m.Value.ToString("0.##");
                default: return Convert.ToString(v, System.Globalization.CultureInfo.InvariantCulture);
            }
        }

        private EntityReference EnsureCaseIssue(Entity caseRow, EntityReference customer, EntityReference account, EntityReference owner)
        {
            var q = new QueryExpression(Vox.Issue) { ColumnSet = new ColumnSet(false), TopCount = 1 };
            q.Criteria.AddCondition("vox_case", ConditionOperator.Equal, caseRow.Id);
            var found = _svc.RetrieveMultiple(q).Entities.FirstOrDefault();
            if (found != null) return found.ToEntityReference();

            var issue = new Entity(Vox.Issue)
            {
                ["vox_name"] = Clip(caseRow.GetAttributeValue<string>("title") ?? "Case", 400),
                ["vox_grouping"] = new OptionSetValue(Vox.GroupCase),
                ["vox_groupingconfidence"] = 1m,
                ["vox_case"] = caseRow.ToEntityReference(),
            };
            if (customer?.LogicalName == "contact") issue["vox_contact"] = customer;
            if (account != null) issue["vox_account"] = account;
            if (owner != null) issue["ownerid"] = owner;
            return new EntityReference(Vox.Issue, _svc.Create(issue));
        }

        private static string Clip(string s, int max) => s == null ? null : (s.Length <= max ? s : s.Substring(0, max));
    }
}
