// Defense-in-depth security helpers for MoonPaper API routes:
// - Strict same-origin CSRF verification (Sec-Fetch-Site + Origin / Referer)
// - Hard byte-capped JSON body parser with prototype-pollution key stripping
// - Real DNS-lookup SSRF protection (blocks loopback, RFC1918, cloud metadata, IPv6 private/mapped)
// - Strict raster-only image URL sanitizer (blocks SVG XSS, javascript:, CSS url() injection)
// - Strict UUID, search term, and timing-safe secret validation
import crypto from "node:crypto";
import dns from "node:dns/promises";
import net from "node:net";

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_DATA_IMAGE_RE = /^data:image\/(?:webp|png|jpeg|jpg|gif);base64,[A-Za-z0-9+/=]+$/i;

export function originOfRequest(request) {
  const url = new URL(request.url);
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || url.protocol.replace(":", "");
  const host = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || request.headers.get("host") || url.host;
  return `${proto}://${host}`;
}

export function constantTimeEqual(a, b) {
  const x = Buffer.from(String(a ?? ""), "utf8");
  const y = Buffer.from(String(b ?? ""), "utf8");
  if (x.length !== y.length) {
    // Burn comparable time before returning false.
    crypto.timingSafeEqual(x, Buffer.alloc(x.length));
    return false;
  }
  return crypto.timingSafeEqual(x, y);
}

// Verifies that mutating browser requests originate from this exact site (CSRF protection).
export function verifySameOrigin(request) {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return null;

  const fetchSite = (request.headers.get("sec-fetch-site") || "").toLowerCase().trim();
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    return "Cross-site requests are blocked.";
  }

  const expected = originOfRequest(request);
  const origin = request.headers.get("origin");
  if (origin) {
    if (origin !== expected) return "Invalid request origin.";
    return null;
  }

  const referer = request.headers.get("referer");
  if (referer) {
    try {
      if (new URL(referer).origin !== expected) return "Invalid request referer.";
    } catch {
      return "Invalid request referer.";
    }
  }
  return null;
}

function stripDangerousKeys(val, depth = 0) {
  if (depth > 24 || val === null || typeof val !== "object") return val;
  if (Array.isArray(val)) return val.map((item) => stripDangerousKeys(item, depth + 1));
  const out = Object.create(null);
  for (const [k, v] of Object.entries(val)) {
    if (FORBIDDEN_KEYS.has(k)) continue;
    out[k] = stripDangerousKeys(v, depth + 1);
  }
  return out;
}

// Reads and parses a JSON request body with a hard byte limit and prototype-pollution guard.
export async function readJsonBody(request, { maxBytes = 1_000_000 } = {}) {
  const ct = (request.headers.get("content-type") || "").toLowerCase();
  if (ct && !ct.includes("application/json")) {
    return { error: "Content-Type must be application/json.", status: 415 };
  }
  const declared = Number(request.headers.get("content-length") || 0);
  if (Number.isFinite(declared) && declared > maxBytes) {
    return { error: "Request body is too large.", status: 413 };
  }

  let text = "";
  if (request.body) {
    const reader = request.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          try { await reader.cancel(); } catch { /* ignore */ }
          return { error: "Request body is too large.", status: 413 };
        }
        chunks.push(value);
      }
    } catch {
      return { error: "Could not read request body.", status: 400 };
    }
    text = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf8");
  } else {
    text = await request.text();
    if (Buffer.byteLength(text, "utf8") > maxBytes) {
      return { error: "Request body is too large.", status: 413 };
    }
  }

  if (!text.trim()) return { data: {} };
  try {
    return { data: stripDangerousKeys(JSON.parse(text)) };
  } catch {
    return { error: "The request body is not valid JSON.", status: 400 };
  }
}

// ---------- SSRF & Private IP protection ----------

export function isPrivateIp(ip) {
  const raw = String(ip ?? "").trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!raw) return true;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1 or ::ffff:7f00:1
  if (raw.startsWith("::ffff:")) {
    const mapped = raw.slice(7);
    if (net.isIPv4(mapped)) return isPrivateIp(mapped);
    const hexParts = mapped.split(":");
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (Number.isFinite(hi) && Number.isFinite(lo)) {
        const v4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
        return isPrivateIp(v4);
      }
    }
    return true;
  }

  if (net.isIPv4(raw)) {
    const [a, b] = raw.split(".").map(Number);
    return (
      a === 0 || // 0.0.0.0/8
      a === 10 || // 10.0.0.0/8 (RFC1918)
      a === 127 || // 127.0.0.0/8 (loopback)
      (a === 100 && b >= 64 && b <= 127) || // 100.64.0.0/10 (CGNAT)
      (a === 169 && b === 254) || // 169.254.0.0/16 (link-local & cloud metadata)
      (a === 172 && b >= 16 && b <= 31) || // 172.16.0.0/12 (RFC1918)
      (a === 192 && b === 168) || // 192.168.0.0/16 (RFC1918)
      (a === 192 && b === 0) || // 192.0.0.0/24, 192.0.2.0/24
      (a === 198 && (b === 18 || b === 19)) || // 198.18.0.0/15 (benchmark)
      a >= 224 // multicast & reserved
    );
  }

  if (net.isIPv6(raw)) {
    return (
      raw === "::" ||
      raw === "::1" ||
      raw.startsWith("fc") ||
      raw.startsWith("fd") || // fc00::/7 unique local
      raw.startsWith("fe8") ||
      raw.startsWith("fe9") ||
      raw.startsWith("fea") ||
      raw.startsWith("feb") || // fe80::/10 link-local
      raw.startsWith("ff") || // multicast
      raw.startsWith("100::") || // discard prefix
      raw.startsWith("2001:db8") // documentation
    );
  }

  return true;
}

export function isPrivateHostnameString(host) {
  const h = String(host ?? "").toLowerCase().replace(/^\[|\]$/g, "").replace(/\.+$/, "");
  if (!h) return true;
  if (h === "localhost" || /\.(localhost|local|internal|home|lan|arpa|intranet|corp|private)$/.test(h)) return true;
  if (h === "metadata" || h === "metadata.google.internal") return true;
  if (net.isIP(h)) return isPrivateIp(h);
  return false;
}

// Resolves DNS and blocks any hostname resolving to loopback, RFC1918, or metadata IPs (defeats DNS rebinding).
export async function assertSafeRemoteUrl(raw, { requireHttps = true, blockPrivate = true } = {}) {
  let url;
  try {
    url = new URL(String(raw ?? "").trim());
  } catch {
    return { error: "The base URL is not a valid URL." };
  }
  if (!["https:", "http:"].includes(url.protocol)) {
    return { error: "The base URL must start with https://." };
  }
  if (requireHttps && url.protocol !== "https:") {
    return { error: "The base URL must use https:// when relayed." };
  }
  if (url.username || url.password) {
    return { error: "Credentials cannot be embedded inside the base URL." };
  }
  if (blockPrivate) {
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (isPrivateHostnameString(host)) {
      return { error: "The relay can't reach private or local addresses. Switch this connection to Direct mode." };
    }
    if (!net.isIP(host)) {
      let records;
      try {
        records = await dns.lookup(host, { all: true, verbatim: true });
      } catch {
        return { error: "Could not resolve that host name. Check the base URL." };
      }
      if (!records?.length || records.some((r) => isPrivateIp(r.address))) {
        return { error: "That host resolves to a private or reserved address and cannot be relayed." };
      }
    }
  }
  return { url };
}

// ---------- Input & media sanitizers ----------

export function isUuid(val) {
  return UUID_RE.test(String(val ?? "").trim());
}

export function safeSearchTerm(raw, max = 80) {
  return String(raw ?? "")
    .trim()
    .replace(/[.,(){}[\]:\\"%_*'<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

// Strictly allows safe raster base64 images (never SVG) or clean HTTPS URLs without CSS/HTML metacharacters.
export function sanitizeImageUrl(raw, { maxBytes = 700_000, allowHttps = true } = {}) {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  if (s.length > maxBytes) return "";
  if (/[\r\n\t"'()\\<>]/.test(s)) return "";
  if (SAFE_DATA_IMAGE_RE.test(s)) return s;
  if (allowHttps && s.startsWith("https://")) {
    try {
      const u = new URL(s);
      if (u.protocol === "https:" && !u.username && !u.password && !isPrivateHostnameString(u.hostname)) {
        return u.toString();
      }
    } catch {
      return "";
    }
  }
  return "";
}
