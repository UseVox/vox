using System;
using System.Collections.Generic;
using System.Linq;

namespace Vox.Plugins.Services
{
    // One pass under caller permissions, bounded example memory even across thousands of pages.
    internal sealed class Population
    {
        private sealed class Stats
        {
            public int N, Negative, Scored, Repeat, Risk, Rated;
            public double Sentiment, Effort;
            public void Add(InsightLite r)
            {
                N++;
                if (r.Repeat) Repeat++;
                if (r.Churn >= 0.6) Risk++;
                if (r.Sentiment.HasValue) { Sentiment += r.Sentiment.Value; Scored++; if (r.Sentiment <= -0.15) Negative++; }
                if (r.Effort.HasValue) { Effort += r.Effort.Value; Rated++; }
            }
            private static string Mean(double sum,int n) => n == 0 ? "unknown" : (sum / n).ToString("0.00");
            public override string ToString() => $"{N} conversations, {Negative}/{Scored} negative, sentiment {Mean(Sentiment,Scored)}, {Repeat} repeat flags, {Risk} high risk, effort {Mean(Effort,Rated)}";
        }
        private readonly Stats total = new Stats();
        private readonly Dictionary<string,Stats>[] groups = Enumerable.Range(0,5).Select(_ => new Dictionary<string,Stats>()).ToArray();
        private readonly List<(InsightLite row,int score)> best = new List<(InsightLite,int)>();
        public int Count => total.N;
        public List<InsightLite> Examples => best.Select(x=>x.row).ToList();

        public void Add(InsightLite row, int score, int limit)
        {
            total.Add(row);
            var week = row.Started.Date.AddDays(-(((int)row.Started.DayOfWeek+6)%7));
            var labels = new[]{row.TopicName,row.Channel,row.CustomerType,row.City,week.ToString("yyyy-MM-dd")};
            for(int i=0;i<groups.Length;i++)
            {
                var group = groups[i];
                var key = labels[i] ?? "Unknown";
                if(!group.ContainsKey(key) && group.Count >= 5000) key = "Other (grouped)";
                if(!group.TryGetValue(key,out var stat)) group[key]=stat=new Stats();
                stat.Add(row);
            }
            if(limit==0 || (best.Count>=limit && best[limit-1].score>=score)) return;
            var pos=best.FindIndex(x=>x.score<score);
            best.Insert(pos<0?best.Count:pos,(row,score));
            if(best.Count>limit) best.RemoveAt(limit);
        }

        public string Describe()
        {
            if(Count==0) return "No matching conversations.";
            var names=new[]{"topic","channel","customer type","location","week starting"};
            return total + "\n"+string.Join("\n",groups.Select((g,i)=>"By "+names[i]+" (top 12): "+
                string.Join("; ",g.OrderByDescending(x=>x.Value.N).Take(12).Select(x=>x.Key+" = "+x.Value))));
        }
    }
}
