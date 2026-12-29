type Query = Record<string, string | number | boolean | undefined>;

export class QuranApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

// Read env lazily, because dotenv.config() runs after imports in index.ts.
// Production by default; set QF_ENV=prelive in .env to use prelive.
function getUrls() {
  return process.env.QF_ENV === "Development"
    ? { oauth: "https://prelive-oauth2.quran.foundation", api: "https://apis-prelive.quran.foundation" }
    : { oauth: "https://oauth2.quran.foundation", api: "https://apis.quran.foundation" };
}

let token: { value: string; expiresAt: number } | null = null;

async function getAccessToken(): Promise<string> {
  if (token && Date.now() < token.expiresAt) return token.value;

  const basic = Buffer.from(
    `${process.env.Client_ID}:${process.env.Client_Secret}`,
  ).toString("base64");

  const res = await fetch(`${getUrls().oauth}/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials&scope=content",
  });

  if (!res.ok) throw new QuranApiError(`Token request failed: ${res.status}`, res.status);

  const data = (await res.json()) as { access_token: string; expires_in: number };
  token = {
    value: data.access_token,
    expiresAt: Date.now() + (data.expires_in - 60) * 1000, // refresh 1 min early
  };
  return token.value;
}

const cache = new Map<string, { data: unknown; expiresAt: number }>();

export async function qfGet<T = any>(
  path: string,
  query: Query = {},
  ttlMs = 0, // > 0 enables in-memory caching
): Promise<T> {
  const url = new URL(`${getUrls().api}/content/api/v4${path}`);
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
  }

  const key = url.toString();
  const hit = cache.get(key);
  if (ttlMs && hit && hit.expiresAt > Date.now()) return hit.data as T;

  const doFetch = async () =>
    fetch(url, {
      headers: {
        "x-auth-token": await getAccessToken(),
        "x-client-id": process.env.Client_ID!,
        Accept: "application/json",
      },
    });

  let res = await doFetch();
  if (res.status === 401) {
    token = null; // token may have expired early, retry once
    res = await doFetch();
  }
  if (!res.ok) throw new QuranApiError(`Quran API ${res.status} on ${path}`, res.status);

  const data = (await res.json()) as T;
  if (ttlMs) cache.set(key, { data, expiresAt: Date.now() + ttlMs });
  return data;
}