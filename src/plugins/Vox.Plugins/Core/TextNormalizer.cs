using System;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;

namespace Vox.Plugins.Core
{
    /// <summary>Turns activity bodies (often HTML email) into compact plain text suitable for LLM analysis.</summary>
    public static class TextNormalizer
    {
        private static readonly Regex ScriptStyle = new Regex(@"<(script|style|head)[^>]*>[\s\S]*?</\1>", RegexOptions.IgnoreCase | RegexOptions.Compiled);
        private static readonly Regex BlockBreaks = new Regex(@"<\s*(br|/p|/div|/li|/tr|/h[1-6]|/blockquote)\b[^>]*>", RegexOptions.IgnoreCase | RegexOptions.Compiled);
        private static readonly Regex Tags = new Regex(@"<[^>]+>", RegexOptions.Compiled);
        private static readonly Regex MultiSpace = new Regex(@"[ \t ]+", RegexOptions.Compiled);
        private static readonly Regex MultiNewline = new Regex(@"\n{3,}", RegexOptions.Compiled);

        /// <summary>Lines that typically start quoted history in a reply.</summary>
        private static readonly Regex QuoteHeader = new Regex(
            @"^(On .{3,200} wrote:|-{2,}\s*Original Message\s*-{2,}|From:\s.+|_{5,}|Sent from my \w+)",
            RegexOptions.IgnoreCase | RegexOptions.Multiline | RegexOptions.Compiled);

        public static string HtmlToText(string html)
        {
            if (string.IsNullOrWhiteSpace(html)) return string.Empty;
            var s = ScriptStyle.Replace(html, " ");
            s = BlockBreaks.Replace(s, "\n");
            s = Tags.Replace(s, " ");
            s = WebUtility.HtmlDecode(s);
            s = s.Replace("\r\n", "\n").Replace('\r', '\n');
            s = MultiSpace.Replace(s, " ");
            var lines = s.Split('\n');
            var sb = new StringBuilder();
            foreach (var line in lines) sb.Append(line.Trim()).Append('\n');
            return MultiNewline.Replace(sb.ToString(), "\n\n").Trim();
        }

        /// <summary>Removes quoted reply history and "&gt;" quoted lines, keeping only the newest message.</summary>
        public static string StripQuotedHistory(string text)
        {
            if (string.IsNullOrEmpty(text)) return string.Empty;
            var m = QuoteHeader.Match(text);
            var head = m.Success && m.Index > 0 ? text.Substring(0, m.Index) : text;
            var sb = new StringBuilder();
            foreach (var line in head.Split('\n'))
            {
                if (line.TrimStart().StartsWith(">", StringComparison.Ordinal)) continue;
                sb.Append(line).Append('\n');
            }
            return sb.ToString().Trim();
        }

        /// <summary>Truncates to a character budget, keeping the start and end (customer opening and resolution).</summary>
        public static string Truncate(string text, int maxChars)
        {
            if (text == null) return string.Empty;
            if (maxChars <= 0 || text.Length <= maxChars) return text;
            var head = (int)(maxChars * 0.6);
            var tail = maxChars - head - 20;
            if (tail < 0) tail = 0;
            return text.Substring(0, head) + "\n[… truncated …]\n" + text.Substring(text.Length - tail);
        }
    }
}
