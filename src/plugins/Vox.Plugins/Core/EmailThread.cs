using System;

namespace Vox.Plugins.Core
{
    /// <summary>Derives a stable thread key for email activities.</summary>
    public static class EmailThread
    {
        /// <summary>
        /// Outlook/Exchange conversation index: the first 22 bytes identify the thread; replies append 5-byte blocks.
        /// Falls back to the normalised subject + customer when no index is available.
        /// </summary>
        public static string Key(string conversationIndexBase64, string subject, string customerId)
        {
            if (!string.IsNullOrWhiteSpace(conversationIndexBase64))
            {
                try
                {
                    var bytes = Convert.FromBase64String(conversationIndexBase64.Trim());
                    if (bytes.Length >= 22)
                    {
                        // 21 bytes encode to exactly 28 base64 chars, so the key is also a usable
                        // LIKE prefix over the raw conversationindex column of every message in the thread.
                        return "ci:" + IndexPrefix(conversationIndexBase64);
                    }
                }
                catch (FormatException)
                {
                    // fall through to subject-based key
                }
            }
            return "subj:" + NormalizeSubject(subject) + "|" + (customerId ?? string.Empty).ToLowerInvariant();
        }

        /// <summary>First 28 base64 characters (21 bytes) of a conversation index: shared by all messages in a thread.</summary>
        public static string IndexPrefix(string conversationIndexBase64) =>
            conversationIndexBase64 != null && conversationIndexBase64.Trim().Length >= 28 ? conversationIndexBase64.Trim().Substring(0, 28) : null;

        public static string NormalizeSubject(string subject)
        {
            if (string.IsNullOrWhiteSpace(subject)) return string.Empty;
            var s = subject.Trim();
            // Strip any number of reply/forward prefixes, including localised and bracketed CRM tokens.
            var changed = true;
            while (changed)
            {
                changed = false;
                foreach (var p in new[] { "re:", "fw:", "fwd:", "aw:", "wg:", "sv:", "vs:", "tr:", "rif:" })
                {
                    if (s.StartsWith(p, StringComparison.OrdinalIgnoreCase)) { s = s.Substring(p.Length).TrimStart(); changed = true; }
                }
            }
            s = System.Text.RegularExpressions.Regex.Replace(s, @"\s*(CRM:\d+|\[[A-Z]{2,5}-?\d+\])\s*", " ").Trim();
            return s.ToLowerInvariant();
        }
    }
}
