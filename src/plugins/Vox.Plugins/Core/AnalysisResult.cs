using System;
using System.Collections.Generic;
using System.Linq;

namespace Vox.Plugins.Core
{
    public sealed class SignalItem
    {
        public int Type { get; set; }        // vox_signaltype value
        public string Subject { get; set; }
        public double? Polarity { get; set; }
        public string Quote { get; set; }
        public string Name { get; set; }
    }

    /// <summary>Typed, validated view over the model's JSON output (see data/prompts/conversation-analysis.v1.json).</summary>
    public sealed class AnalysisResult
    {
        public string Summary { get; set; }
        public string ReasonForContact { get; set; }
        public int Outcome { get; set; }
        public string PrimaryTopicId { get; set; }
        public List<string> SecondaryTopicIds { get; set; } = new List<string>();
        public string UnmatchedTopicSuggestion { get; set; }
        public double Sentiment { get; set; }
        public double SentimentStart { get; set; }
        public double SentimentEnd { get; set; }
        public int SentimentLabel { get; set; }
        public int Effort { get; set; }
        public double ChurnRisk { get; set; }
        public bool IsRepeat { get; set; }
        public List<string> KeyPhrases { get; set; } = new List<string>();
        public string Language { get; set; }
        public List<SignalItem> Signals { get; set; } = new List<SignalItem>();

        // vox_signaltype values (prefix 58620): order matches schema.mjs
        public const int Friction = 586200000, ProductMention = 586200001, FeatureRequest = 586200002, Bug = 586200003, Praise = 586200004,
            Objection = 586200005, Competitor = 586200006, Pricing = 586200007, Buying = 586200008, Churn = 586200009, Repeat = 586200010,
            Chasing = 586200011, EffortDriver = 586200012;

        private static readonly Dictionary<string, int> Outcomes = new Dictionary<string, int>
        {
            ["resolved"] = 586200000, ["unresolved"] = 586200001, ["pending"] = 586200002, ["escalated"] = 586200003, ["unknown"] = 586200004,
        };

        private static readonly Dictionary<string, int> Labels = new Dictionary<string, int>
        {
            ["very_negative"] = 586200000, ["negative"] = 586200001, ["neutral"] = 586200002, ["positive"] = 586200003, ["very_positive"] = 586200004, ["mixed"] = 586200005,
        };

        public static AnalysisResult FromJson(string json, ISet<string> validTopicIds)
        {
            var root = Json.Parse(StripFences(json));
            if (Json.Obj(root) == null) throw new FormatException("Model output is not a JSON object");
            var r = new AnalysisResult
            {
                Summary = Clip(Json.Str(root, "summary"), 4000),
                ReasonForContact = Clip(Json.Str(root, "reasonForContact"), 400),
                Outcome = Outcomes.TryGetValue((Json.Str(root, "outcome") ?? "unknown").ToLowerInvariant(), out var o) ? o : Outcomes["unknown"],
                UnmatchedTopicSuggestion = Clip(Json.Str(root, "unmatchedTopicSuggestion"), 200),
                Language = Clip(Json.Str(root, "language"), 10),
            };

            var primary = Json.Str(root, "primaryTopicId");
            r.PrimaryTopicId = primary != null && validTopicIds.Contains(primary.ToLowerInvariant()) ? primary.ToLowerInvariant() : null;
            r.SecondaryTopicIds = Json.Arr(Json.Get(root, "secondaryTopicIds")).OfType<string>().Select(s => s.ToLowerInvariant())
                .Where(s => validTopicIds.Contains(s) && s != r.PrimaryTopicId).Distinct().Take(3).ToList();

            var sent = Json.Get(root, "sentiment");
            r.Sentiment = Clamp(Json.Num(sent, "overall") ?? 0, -1, 1);
            r.SentimentStart = Clamp(Json.Num(sent, "start") ?? r.Sentiment, -1, 1);
            r.SentimentEnd = Clamp(Json.Num(sent, "end") ?? r.Sentiment, -1, 1);
            var label = (Json.Str(sent, "label") ?? string.Empty).ToLowerInvariant();
            r.SentimentLabel = Labels.TryGetValue(label, out var l) ? l : LabelFor(r.Sentiment);

            r.Effort = (int)Clamp(Math.Round(Json.Num(root, "effort") ?? 2), 1, 5);
            r.ChurnRisk = Clamp(Json.Num(Json.Get(root, "churnRisk"), "score") ?? 0, 0, 1);
            r.KeyPhrases = Json.Arr(Json.Get(root, "keyPhrases")).OfType<string>().Select(p => Clip(p.Trim().ToLowerInvariant(), 60))
                .Where(p => p.Length > 1).Distinct().Take(8).ToList();

            foreach (var f in Json.Arr(Json.Get(root, "frictions")).Take(5))
                r.Signals.Add(new SignalItem { Type = Friction, Name = Clip(Json.Str(f, "description"), 200), Subject = Json.Str(f, "severity"), Quote = Clip(Json.Str(f, "quote"), 2000), Polarity = -0.5 });

            foreach (var p in Json.Arr(Json.Get(root, "productMentions")).Take(5))
            {
                var kind = (Json.Str(p, "kind") ?? string.Empty).ToLowerInvariant();
                var type = kind == "feature_request" ? FeatureRequest : kind == "bug" ? Bug : kind == "praise" ? Praise : ProductMention;
                var product = Json.Str(p, "product");
                var feature = Json.Str(p, "feature");
                r.Signals.Add(new SignalItem { Type = type, Name = Clip(feature != null ? product + " – " + feature : product, 200), Subject = Clip(product, 200), Polarity = Json.Num(p, "polarity"), Quote = Clip(Json.Str(p, "quote"), 2000) });
            }

            foreach (var s in Json.Arr(Json.Get(root, "salesSignals")).Take(5))
            {
                var kind = (Json.Str(s, "kind") ?? string.Empty).ToLowerInvariant();
                var type = kind == "objection" ? Objection : kind == "competitor_mention" ? Competitor : kind == "pricing_concern" ? Pricing : Buying;
                r.Signals.Add(new SignalItem { Type = type, Name = Clip(Json.Str(s, "subject"), 200), Subject = Clip(Json.Str(s, "subject"), 200), Quote = Clip(Json.Str(s, "quote"), 2000) });
            }

            foreach (var s in Json.Arr(Json.Get(root, "repeatSignals")).Take(3))
            {
                var kind = Json.Str(s, "kind") ?? "contacted_before";
                r.Signals.Add(new SignalItem { Type = kind == "chasing" ? Chasing : Repeat, Name = kind.Replace('_', ' '), Quote = Clip(Json.Str(s, "quote"), 2000) });
                r.IsRepeat = true;
            }

            foreach (var d in Json.Arr(Json.Get(root, "effortDrivers")).OfType<string>().Take(5))
                r.Signals.Add(new SignalItem { Type = EffortDriver, Name = Clip(d, 200) });

            if (r.ChurnRisk >= 0.6)
                r.Signals.Add(new SignalItem { Type = Churn, Name = Clip(Json.Str(Json.Get(root, "churnRisk"), "reason") ?? "Churn risk", 200), Polarity = -r.ChurnRisk });

            if (string.IsNullOrWhiteSpace(r.Summary) || string.IsNullOrWhiteSpace(r.ReasonForContact))
                throw new FormatException("Model output missing summary or reasonForContact");
            return r;
        }

        public static int LabelFor(double s) =>
            s <= -0.6 ? Labels["very_negative"] : s <= -0.15 ? Labels["negative"] : s < 0.15 ? Labels["neutral"] : s < 0.6 ? Labels["positive"] : Labels["very_positive"];

        private static string StripFences(string s)
        {
            if (s == null) return "{}";
            s = s.Trim();
            if (s.StartsWith("```", StringComparison.Ordinal))
            {
                var nl = s.IndexOf('\n');
                s = nl >= 0 ? s.Substring(nl + 1) : s;
                if (s.EndsWith("```", StringComparison.Ordinal)) s = s.Substring(0, s.Length - 3);
            }
            return s.Trim();
        }

        private static double Clamp(double v, double min, double max) => double.IsNaN(v) ? 0 : Math.Max(min, Math.Min(max, v));
        /// <summary>Removes control characters (e.g. NUL) that Dataverse rejects, then truncates.</summary>
        private static string Clip(string s, int max)
        {
            if (s == null) return null;
            var sb = new System.Text.StringBuilder(s.Length);
            foreach (var c in s) if (!char.IsControl(c) || c == '\n' || c == '\t') sb.Append(c);
            var clean = sb.ToString();
            return clean.Length <= max ? clean : clean.Substring(0, max);
        }
    }
}
