using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace Vox.Plugins.Core
{
    public sealed class TranscriptTurn
    {
        public string Speaker { get; set; } // "Customer" | "Agent" | "Bot"
        public string Text { get; set; }
        public DateTime? Timestamp { get; set; }
    }

    /// <summary>
    /// Parses Contact Center transcripts into speaker-labelled turns. Tolerant of the formats seen in the wild:
    /// messaging transcripts (annotation documentbody: JSON array of activities with content/from/tags),
    /// voice transcripts (phrases with role and text), and conversationrecord JSON.
    /// </summary>
    public static class TranscriptParser
    {
        private static readonly string[] ContainerKeys = { "Content", "content", "messages", "Messages", "phrases", "recognizedPhrases", "transcript", "Transcript", "activities" };

        public static IList<TranscriptTurn> Parse(string json)
        {
            var turns = new List<TranscriptTurn>();
            if (string.IsNullOrWhiteSpace(json) || !Json.TryParse(json, out var root)) return turns;

            foreach (var item in Enumerate(root))
            {
                var text = FirstString(item, "content", "text", "Text", "displayText", "message");
                if (string.IsNullOrWhiteSpace(text)) continue;
                var tags = (FirstString(item, "tags") ?? string.Empty).ToLowerInvariant();
                if (tags.Contains("system") || tags.Contains("typing")) continue;
                turns.Add(new TranscriptTurn
                {
                    Speaker = SpeakerOf(item),
                    Text = TextNormalizer.HtmlToText(text),
                    Timestamp = FirstDate(item, "created", "timestamp", "createdDateTime"),
                });
            }
            return turns;
        }

        public static string ToPlainText(IList<TranscriptTurn> turns, int maxChars)
        {
            var sb = new StringBuilder();
            foreach (var t in turns) sb.Append(t.Speaker).Append(": ").Append(t.Text).Append('\n');
            return TextNormalizer.Truncate(sb.ToString().Trim(), maxChars);
        }

        private static IEnumerable<object> Enumerate(object root)
        {
            if (root is List<object> arr) { foreach (var t in arr) yield return t; yield break; }
            if (root is Dictionary<string, object> obj)
            {
                foreach (var key in ContainerKeys)
                {
                    if (!obj.TryGetValue(key, out var child) || child == null) continue;
                    if (child is string nestedJson)
                    {
                        if (!Json.TryParse(nestedJson, out var nested)) continue;
                        foreach (var t in Enumerate(nested)) yield return t;
                        yield break;
                    }
                    foreach (var t in Enumerate(child)) yield return t;
                    yield break;
                }
                yield return obj;
            }
        }

        private static string SpeakerOf(object item)
        {
            var role = (FirstString(item, "role", "participantRole", "ParticipantType", "speaker") ?? string.Empty).ToLowerInvariant();
            var from = Json.Get(item, "from");
            var isApp = Json.Get(from, "application") != null;
            var hasUser = Json.Get(from, "user") != null;
            var tags = (FirstString(item, "tags") ?? string.Empty).ToLowerInvariant();
            if (role.Contains("bot") || tags.Contains("bot")) return "Bot";
            if (role.Contains("agent") || role.Contains("representative") || tags.Contains("agent")) return "Agent";
            if (role.Contains("customer") || role.Contains("enduser") || role.Contains("user")) return "Customer";
            if (isApp) return "Agent";
            return "Customer";
        }

        private static string FirstString(object item, params string[] names)
        {
            if (!(item is Dictionary<string, object> o)) return item as string;
            foreach (var n in names)
            {
                if (!o.TryGetValue(n, out var v) || v == null) continue;
                if (v is string s) return s;
                if (v is List<object> l) return string.Join(",", l);
            }
            return null;
        }

        private static DateTime? FirstDate(object item, params string[] names)
        {
            foreach (var n in names)
            {
                var s = Json.Str(item, n);
                if (s != null && DateTime.TryParse(s, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal, out var d)) return d;
            }
            return null;
        }
    }
}
