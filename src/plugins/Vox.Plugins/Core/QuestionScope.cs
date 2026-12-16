using System;
using System.Linq;
using System.Text.RegularExpressions;

namespace Vox.Plugins.Core
{
    // A planner may propose every available dimension for a broad question.
    // Only apply a proposed restriction when the question supplies matching words.
    public static class QuestionScope
    {
        private static readonly string[] Generic = { "contacts", "contact", "customers", "customer", "account", "service", "other", "support", "general" };

        // Dataverse uses a half-open interval. Leaders expect the last included day.
        public static string Period(DateTime from, DateTime to) =>
            $"{from:yyyy-MM-dd} to {(to > from ? to.AddTicks(-1) : to):yyyy-MM-dd}";

        public static bool Mentions(string question, string label, bool exact = false)
        {
            if (string.IsNullOrWhiteSpace(label)) return false;
            var q = " " + Words(question) + " ";
            var value = Words(label);
            if (value.Length == 0) return false;
            if (q.Contains(" " + value + " ")) return true;
            if (exact) return false;
            return value.Split(' ').Any(w => w.Length >= 4 && !Generic.Contains(w) &&
                (q.Contains(" " + w + " ") || (w.EndsWith("s", StringComparison.Ordinal) && q.Contains(" " + w.TrimEnd('s') + " "))));
        }

        public static bool HasTimePeriod(string question) => Regex.IsMatch(question ?? "",
            @"\b(today|yesterday|week(s|ly)?|months?|quarters?|years?|days?|since|before|after|ytd|q[1-4]|20\d{2}|jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|jun(e)?|jul(y)?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)\b",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

        private static string Words(string text) => Regex.Replace((text ?? "").ToLowerInvariant(), @"[^\p{L}\p{N}]+", " ").Trim();
    }
}
