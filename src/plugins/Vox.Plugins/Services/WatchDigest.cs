using System;
using System.Linq;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Vox.Plugins.Core;

namespace Vox.Plugins.Services
{
    // Scheduled Power Automate action. No impersonation, recipient parameters or customer text in the response.
    internal static class WatchDigest
    {
        private sealed class Watch
        {
            public string Key, Phrase, Route;
            public int Threshold, Count;
            public double Since;
            public bool Unread;
        }

        private static IEnumerable<Entity> Read(IOrganizationService user, QueryExpression q)
        {
            q.PageInfo = new PagingInfo { Count = 5000, PageNumber = 1 };
            while (true)
            {
                var page = user.RetrieveMultiple(q);
                foreach (var e in page.Entities) yield return e;
                if (!page.MoreRecords) yield break;
                q.PageInfo.PageNumber++;
                q.PageInfo.PagingCookie = page.PagingCookie;
            }
        }

        private static string Normalize(string value) => Regex.Replace((value ?? "").ToLowerInvariant(), @"[^\p{L}\p{N}]+", " ").Trim();
        private static string Result(IEnumerable<Watch> watches) => Json.Serialize(new Dictionary<string,object> {
            ["email"] = watches.Count(w=>w.Route=="email" && w.Unread && w.Count>=w.Threshold),
            ["teams"] = watches.Count(w=>w.Route=="teams" && w.Unread && w.Count>=w.Threshold)
        });

        public static string Run(IOrganizationService user, Guid caller)
        {
            var now = DateTime.UtcNow;
            var start = now.Date.AddDays(-29);
            var q = new QueryExpression("vox_alertrule") { ColumnSet = new ColumnSet("vox_minvolume","vox_slicejson") };
            q.Criteria.AddCondition("ownerid", ConditionOperator.Equal, caller);
            q.Criteria.AddCondition("vox_metric", ConditionOperator.Equal,"decision.watch");
            q.Criteria.AddCondition("vox_isenabled", ConditionOperator.Equal,true);
            var watches = new List<Watch>();
            foreach (var e in Read(user,q))
            {
                if(!Json.TryParse(e.GetAttributeValue<string>("vox_slicejson"), out var slice)) continue;
                var delivery = Json.Str(slice,"delivery");
                if(delivery!="email" && delivery!="teams") continue;
                var key = Json.Str(slice,"key") ?? "";
                watches.Add(new Watch { Key=key, Route=delivery, Threshold=Math.Max(1,e.GetAttributeValue<int>("vox_minvolume")),
                    Since=Json.Num(slice,"since") ?? 0, Phrase=key.StartsWith("phrase:") ? Normalize(Json.Str(slice,"value")) : "" });
            }
            if(watches.Count==0) return Result(watches);
            var phrases = watches.Any(w=>w.Phrase.Length>0);
            var topics = new QueryExpression(Vox.Topic) { ColumnSet = new ColumnSet("vox_name","vox_parenttopic") };
            topics.Criteria.AddCondition("vox_status",ConditionOperator.Equal,586200000);
            var map = Read(user,topics).ToDictionary(e=>e.Id);
            var signals = new Dictionary<Guid,List<string>>();
            if(phrases)
            {
                var sq = new QueryExpression(Vox.Signal) { ColumnSet = new ColumnSet("vox_conversationinsight","vox_name") };
                sq.Criteria.AddCondition("vox_occurredon", ConditionOperator.GreaterEqual, start);
                sq.Criteria.AddCondition("vox_type",ConditionOperator.LessEqual,586200011);
                foreach(var s in Read(user,sq))
                {
                    var refId=s.GetAttributeValue<EntityReference>("vox_conversationinsight");
                    if(refId==null) continue;
                    if(!signals.TryGetValue(refId.Id,out var names)) signals[refId.Id]=names=new List<string>();
                    names.Add(s.GetAttributeValue<string>("vox_name"));
                }
            }
            var insights = new QueryExpression(Vox.Insight) { ColumnSet = new ColumnSet("vox_primarytopic","vox_opportunity","vox_analysedon","vox_startedon") };
            if(phrases) insights.ColumnSet.AddColumns("vox_reason","vox_keyphrases","vox_analysisjson");
            insights.Criteria.AddCondition("vox_startedon",ConditionOperator.GreaterEqual,start);
            insights.Criteria.AddCondition("vox_startedon",ConditionOperator.LessThan,now.Date.AddDays(1));
            insights.Criteria.AddCondition("vox_status",ConditionOperator.Equal,Vox.Analysed);
            foreach (var row in Read(user,insights))
            {
                var topic=row.GetAttributeValue<EntityReference>("vox_primarytopic")?.Id ?? Guid.Empty;
                var seen=new HashSet<Guid>();
                while(seen.Add(topic) && map.TryGetValue(topic,out var t) && t.GetAttributeValue<EntityReference>("vox_parenttopic") is EntityReference p && map.ContainsKey(p.Id)) topic=p.Id;
                var topicKey="topic:"+(topic==Guid.Empty?"unclassified":topic.ToString("D"));
                var dealKey="deal:"+row.GetAttributeValue<EntityReference>("vox_opportunity")?.Id;
                var stamp=row.GetAttributeValue<DateTime?>("vox_analysedon") ?? row.GetAttributeValue<DateTime>("vox_startedon");
                var text="";
                if(phrases)
                {
                    Json.TryParse(row.GetAttributeValue<string>("vox_analysisjson"),out var data);
                    text=Normalize(string.Join(" ",row.GetAttributeValue<string>("vox_reason"),map.TryGetValue(topic,out var n)?n.GetAttributeValue<string>("vox_name"):"Unclassified",
                        Json.Str(data,"cause"), row.GetAttributeValue<string>("vox_keyphrases"), signals.TryGetValue(row.Id,out var names)?string.Join(" ",names):""));
                }
                foreach(var w in watches)
                {
                    if(w.Key!=topicKey && w.Key!=dealKey && !(w.Phrase.Length>0 && text.Contains(w.Phrase))) continue;
                    w.Count++;
                    if(stamp>now.AddDays(-1) && stamp<=now && (stamp-new DateTime(1970,1,1)).TotalMilliseconds>w.Since) w.Unread=true;
                }
            }
            return Result(watches);
        }
    }
}
