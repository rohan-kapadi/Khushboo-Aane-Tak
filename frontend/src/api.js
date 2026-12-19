const API_BASE = (import.meta.env.VITE_API_URL || "").trim().replace(/\/+$/, "");

function ensureApiBase() {
  if (!API_BASE) {
    throw new Error("VITE_API_URL is not configured. Check your .env file.");
  }
  return API_BASE;
}

async function requestJson(path, options = {}) {
  const base = ensureApiBase();
  const res = await fetch(`${base}${path}`, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export function requestUploadUrl({ contentType, language, title, dadiName }) {
  return requestJson("/upload-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contentType, language, title, dadiName }),
  });
}

export async function uploadAudioToS3(uploadUrl, blob, contentType) {
  const res = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: blob,
  });
  if (!res.ok) {
    throw new Error(`Audio upload failed (${res.status})`);
  }
}

export function startProcess(recipeId) {
  return requestJson("/process", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ recipeId }),
  });
}

export function getRecipe(recipeId) {
  return requestJson(`/recipe/${encodeURIComponent(recipeId)}`);
}

export function resolvePhrase({ recipeId, phraseId, value, unit }) {
  return requestJson("/resolve", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ recipeId, phraseId, value, unit }),
  });
}

export function getAudioUrl(recipeId) {
  return requestJson(`/audio-url/${encodeURIComponent(recipeId)}`);
}
