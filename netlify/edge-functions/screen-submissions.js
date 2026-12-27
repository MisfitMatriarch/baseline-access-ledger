// Compare locally. Never log form fields or store submitted addresses here.
const denied = "b5def209e124718966c6e4411a03c360f17d050c234cb16925a145b7c973a025";

async function restricted(value) {
  if (typeof value !== "string") return false;
  const email = value.trim().toLowerCase();
  if (!email.includes("@") || email.length > 320) return false;
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email));
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("") === denied;
}

// Netlify accepts form posts at multiple paths. Limit invocation to POST.
// Inspect a copy only, leaving the original body and headers intact for Netlify.
export const config = { path: "/*", method: "POST" };

export default async function screen(request) {
  if (request.method !== "POST") return;
  const mime = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  let entries;
  try {
    const copy = request.clone();
    if (mime === "multipart/form-data" || mime === "application/x-www-form-urlencoded") {
      entries = await copy.formData();
    } else {
      const raw = await copy.text();
      if (/^\s*\{/.test(raw)) entries = Object.entries(JSON.parse(raw));
      else if (raw.includes("=")) entries = new URLSearchParams(raw);
      else return;
    }
  } catch {
    return Response.json({ error: "Invalid submission." }, { status: 400 });
  }

  for (const [key, value] of entries) {
    if (!/email|^safe[-_]contact$/i.test(key)) continue;
    for (const item of Array.isArray(value) ? value : [value]) {
      if (await restricted(item)) {
        return Response.json({ error: "Submission declined." }, {
          status: 403, headers: { "Cache-Control": "no-store" }
        });
      }
    }
  }
  // An empty return continues the normal request chain.
}
