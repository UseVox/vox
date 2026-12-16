using System.Collections.Generic;
using System.Text.RegularExpressions;

namespace Vox.Plugins.Core
{
    public static class Template
    {
        private static readonly Regex Token = new Regex(@"\{\{(\w+)\}\}", RegexOptions.Compiled);

        /// <summary>Replaces {{name}} tokens; unknown tokens become "(none)".</summary>
        public static string Fill(string template, IDictionary<string, string> values) =>
            Token.Replace(template ?? string.Empty, m => values.TryGetValue(m.Groups[1].Value, out var v) && !string.IsNullOrWhiteSpace(v) ? v : "(none)");
    }
}
