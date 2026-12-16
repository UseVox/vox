using System;
using System.Collections.Generic;
using System.Net.Http;
using System.Text;

namespace Vox.Plugins.Core
{
    public sealed class ModelConfig
    {
        public string Endpoint { get; set; }    // e.g. https://my-foundry.cognitiveservices.azure.com
        public string Deployment { get; set; }  // deployment name, e.g. vox-fast
        public string ApiKey { get; set; }      // null when using a bearer token (managed identity)
        public string BearerToken { get; set; }
        public int MaxTokens { get; set; } = 4000;
        public double? Temperature { get; set; }
        public string ReasoningEffort { get; set; } // minimal | low | medium | high (reasoning models only)
        public string Provider { get; set; } = "foundry"; // foundry | aibuilder
        public Guid AiBuilderModelId { get; set; }        // msdyn_aimodel id of the "Vox Generic JSON" prompt (aibuilder)
    }

    public sealed class ModelResponse
    {
        public string Content { get; set; }
        public int PromptTokens { get; set; }
        public int CompletionTokens { get; set; }
        public string Model { get; set; }
    }

    /// <summary>Azure AI Foundry / Azure OpenAI chat completions via the v1 API (works with keys or Entra tokens).</summary>
    public sealed class FoundryClient
    {
        private static readonly HttpClient Http = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(100) };

        public static string Origin(string endpoint)
        {
            var origin = (endpoint ?? "").Trim().ToLowerInvariant();
            if (!System.Text.RegularExpressions.Regex.IsMatch(origin,
                @"\Ahttps://[a-z0-9-]{1,63}\.(openai|cognitiveservices|services\.ai)\.azure\.com/?\z"))
                throw new ArgumentException("Enter the HTTPS Azure Foundry resource origin without a path.");
            return origin.TrimEnd('/');
        }

        public static string BuildUrl(string endpoint) => Origin(endpoint) + "/openai/v1/chat/completions";

        public static string BuildBody(ModelConfig cfg, string system, string user, object jsonSchema)
        {
            var body = new Dictionary<string, object>
            {
                ["model"] = cfg.Deployment,
                ["messages"] = new List<object>
                {
                    new Dictionary<string, object> { ["role"] = "system", ["content"] = system },
                    new Dictionary<string, object> { ["role"] = "user", ["content"] = user },
                },
                ["max_completion_tokens"] = cfg.MaxTokens,
            };
            if (cfg.Temperature.HasValue) body["temperature"] = cfg.Temperature.Value;
            if (!string.IsNullOrEmpty(cfg.ReasoningEffort)) body["reasoning_effort"] = cfg.ReasoningEffort;
            body["response_format"] = jsonSchema != null
                ? new Dictionary<string, object>
                {
                    ["type"] = "json_schema",
                    ["json_schema"] = new Dictionary<string, object> { ["name"] = "vox_output", ["strict"] = true, ["schema"] = jsonSchema },
                }
                : (object)new Dictionary<string, object> { ["type"] = "json_object" };
            return Json.Serialize(body);
        }

        /// <summary>
        /// Calls the model. Retries rate limiting (429) and transient 5xx with backoff, honouring Retry-After,
        /// while staying well inside the 2-minute plug-in sandbox limit.
        /// </summary>
        public ModelResponse Complete(ModelConfig cfg, string system, string user, object jsonSchema)
        {
            if (string.IsNullOrWhiteSpace(cfg.Deployment)) throw new ArgumentException("Enter the model deployment name.");
            if (string.IsNullOrWhiteSpace(cfg.ApiKey) && string.IsNullOrWhiteSpace(cfg.BearerToken))
                throw new InvalidOperationException("Provide credentials for this Foundry resource and deployment.");
            var body = BuildBody(cfg, system, user, jsonSchema);
            var started = DateTime.UtcNow;
            for (var attempt = 1; ; attempt++)
            {
                using (var req = new HttpRequestMessage(HttpMethod.Post, BuildUrl(cfg.Endpoint)))
                {
                    if (!string.IsNullOrEmpty(cfg.BearerToken)) req.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", cfg.BearerToken);
                    else req.Headers.Add("api-key", cfg.ApiKey);
                    req.Content = new StringContent(body, Encoding.UTF8, "application/json");
                    var res = Http.SendAsync(req).GetAwaiter().GetResult();
                    var text = res.Content.ReadAsStringAsync().GetAwaiter().GetResult();
                    if (res.IsSuccessStatusCode) return ParseResponse(text);

                    var status = (int)res.StatusCode;
                    var retryable = status == 429 || status == 500 || status == 502 || status == 503 || status == 504;
                    var wait = RetryDelay(res, attempt);
                    var elapsed = DateTime.UtcNow - started;
                    if (retryable && attempt < 4 && elapsed + wait < TimeSpan.FromSeconds(70))
                    {
                        System.Threading.Thread.Sleep(wait);
                        continue;
                    }
                    throw new InvalidOperationException($"Model call failed ({status}): {(text.Length > 500 ? text.Substring(0, 500) : text)}");
                }
            }
        }

        private static TimeSpan RetryDelay(HttpResponseMessage res, int attempt)
        {
            var ra = res.Headers.RetryAfter;
            if (ra?.Delta != null) return Min(ra.Delta.Value, TimeSpan.FromSeconds(20));
            if (res.Headers.TryGetValues("retry-after-ms", out var ms) && int.TryParse(System.Linq.Enumerable.FirstOrDefault(ms), out var m))
                return Min(TimeSpan.FromMilliseconds(m), TimeSpan.FromSeconds(20));
            return TimeSpan.FromSeconds(Math.Min(20, 3 * Math.Pow(2, attempt - 1)));
        }

        private static TimeSpan Min(TimeSpan a, TimeSpan b) => a < b ? a : b;

        public static ModelResponse ParseResponse(string text)
        {
            var root = Json.Parse(text);
            var choice = Json.Arr(Json.Get(root, "choices"));
            var message = choice.Count > 0 ? Json.Get(choice[0], "message") : null;
            var usage = Json.Get(root, "usage");
            var refusal = Json.Str(message, "refusal");
            if (!string.IsNullOrEmpty(refusal)) throw new InvalidOperationException("Model refused: " + refusal);
            return new ModelResponse
            {
                Content = Json.Str(message, "content"),
                PromptTokens = (int)(Json.Num(usage, "prompt_tokens") ?? 0),
                CompletionTokens = (int)(Json.Num(usage, "completion_tokens") ?? 0),
                Model = Json.Str(root, "model"),
            };
        }
    }
}
