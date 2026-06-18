export function modelStatus(config) {
  const model = config?.model || {};
  const apiKeyEnv = model.apiKeyEnv || "OCTORACLE_API_KEY";
  const baseUrlEnv = model.baseUrlEnv || "OCTORACLE_MODEL_BASE_URL";
  const hasApiKey = Boolean(process.env[apiKeyEnv]);
  const hasBaseUrl = Boolean(process.env[baseUrlEnv]);
  const enabled = model.enabled !== false && hasApiKey && hasBaseUrl;
  return {
    enabled,
    provider: model.provider || "openai-compatible",
    model: process.env.OCTORACLE_MODEL_NAME || model.defaultModel || "qwen3.7-plus",
    baseUrl: process.env[baseUrlEnv] || "",
    reason: enabled
      ? "model fallback is available"
      : missingReason(model.enabled, hasApiKey, hasBaseUrl)
  };
}

export async function chatWithModel(config, messages) {
  const status = modelStatus(config);
  if (!status.enabled) return null;

  const model = config?.model || {};
  const apiKey = process.env[model.apiKeyEnv || "OCTORACLE_API_KEY"];
  const baseUrl = status.baseUrl.replace(/\/+$/, "");
  const endpoint = baseUrl.endsWith("/v1") ? `${baseUrl}/chat/completions` : `${baseUrl}/v1/chat/completions`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: status.model,
      messages,
      temperature: 0.2
    })
  });

  const raw = await response.text();
  const data = safeJson(raw);
  if (!response.ok) {
    throw new Error(`model request failed: HTTP ${response.status} at ${endpoint}. ${raw.slice(0, 300) || "No response body."}`);
  }
  const content = data?.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new Error(`model response did not contain choices[0].message.content at ${endpoint}. Response: ${raw.slice(0, 300)}`);
  }
  return content;
}

function safeJson(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function missingReason(modelEnabled, hasApiKey, hasBaseUrl) {
  if (modelEnabled === false) return "model disabled in agent.config.json; deterministic routing is active";
  if (!hasApiKey && !hasBaseUrl) return "model API key and base URL are missing; deterministic routing is active";
  if (!hasApiKey) return "model API key is missing; deterministic routing is active";
  if (!hasBaseUrl) return "model base URL is missing; deterministic routing is active";
  return "deterministic routing is active";
}
