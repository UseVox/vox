// Vox supplies the API route. Accept the Azure resource origin only.
export function foundryOrigin(raw: string) {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.pathname !== "/" || url.search || url.hash) return;
    if (/^[a-z0-9-]+\.(openai|cognitiveservices|services\.ai)\.azure\.com$/.test(url.hostname)) return url.origin;
  } catch { return; }
}
