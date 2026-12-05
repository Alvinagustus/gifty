import dns from "node:dns/promises";
import net from "node:net";
import * as cheerio from "cheerio";

export class InvalidUrlError extends Error {
  constructor(message = "Invalid URL") {
    super(message);
    this.name = "InvalidUrlError";
    this.statusCode = 400;
  }
}

export class SsrfError extends Error {
  constructor(message = "Blocked unsafe URL target") {
    super(message);
    this.name = "SsrfError";
    this.statusCode = 400;
  }
}

function parseIpv4ToUint32(ip) {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let num = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    const octet = Number(part);
    if (octet < 0 || octet > 255) return null;
    num = (num * 256 + octet) >>> 0;
  }
  return num >>> 0;
}

function inCidr4(ipNum, baseStr, prefixLen) {
  const baseNum = parseIpv4ToUint32(baseStr);
  if (baseNum === null) return false;
  const mask = prefixLen === 0 ? 0 : (0xffffffff << (32 - prefixLen)) >>> 0;
  return (ipNum & mask) === (baseNum & mask);
}

const BLOCKED_V4_CIDRS = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

function isBlockedIpv4(ip) {
  const num = parseIpv4ToUint32(ip);
  if (num === null) return true;
  return BLOCKED_V4_CIDRS.some(([base, prefix]) => inCidr4(num, base, prefix));
}

function parseIpv6Groups(rawIp) {
  let ip = rawIp.toLowerCase();

  // Convert trailing dotted-quad IPv4 (e.g. ::ffff:127.0.0.1) to two hex groups
  const lastColon = ip.lastIndexOf(":");
  if (lastColon !== -1 && ip.slice(lastColon + 1).includes(".")) {
    const v4Part = ip.slice(lastColon + 1);
    const v4Num = parseIpv4ToUint32(v4Part);
    if (v4Num === null) return null;
    const high = ((v4Num >>> 16) & 0xffff).toString(16);
    const low = (v4Num & 0xffff).toString(16);
    ip = `${ip.slice(0, lastColon)}:${high}:${low}`;
  }

  const halves = ip.split("::");
  if (halves.length > 2) return null;

  const parseSide = (side) => {
    if (!side) return [];
    const parts = side.split(":");
    const groups = [];
    for (const part of parts) {
      if (!/^[0-9a-f]{1,4}$/.test(part)) return null;
      groups.push(Number.parseInt(part, 16));
    }
    return groups;
  };

  if (halves.length === 1) {
    const groups = parseSide(halves[0]);
    if (!groups || groups.length !== 8) return null;
    return groups;
  }

  const left = parseSide(halves[0]);
  const right = parseSide(halves[1]);
  if (!left || !right) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;

  return [...left, ...new Array(missing).fill(0), ...right];
}

function isBlockedIpv6(ip) {
  const groups = parseIpv6Groups(ip);
  if (!groups) return true;

  const allZeroPrefix6 =
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0;

  // ::/128 (unspecified) and ::1/128 (loopback) and ::/96 (IPv4-compatible)
  if (allZeroPrefix6) {
    return true;
  }

  // ::ffff:0:0/96 (IPv4-mapped IPv6)
  if (
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0xffff
  ) {
    return true;
  }

  // ::ffff:0:0:0/96 (RFC 2765 SIIT IPv4-translated IPv6)
  if (
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0xffff &&
    groups[5] === 0
  ) {
    const ipv4 = `${(groups[6] >>> 8) & 0xff}.${groups[6] & 0xff}.${(groups[7] >>> 8) & 0xff}.${groups[7] & 0xff}`;
    if (isBlockedIpv4(ipv4)) {
      return true;
    }
  }

  // 64:ff9b::/96 (NAT64)
  if (
    groups[0] === 0x0064 &&
    groups[1] === 0xff9b &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0
  ) {
    return true;
  }

  // fc00::/7 (unique-local, includes fd00::/8)
  if ((groups[0] & 0xfe00) === 0xfc00) {
    return true;
  }

  // fe80::/10 (link-local)
  if ((groups[0] & 0xffc0) === 0xfe80) {
    return true;
  }

  // ff00::/8 (multicast)
  if ((groups[0] & 0xff00) === 0xff00) {
    return true;
  }

  // 2001:db8::/32 (documentation)
  if (groups[0] === 0x2001 && groups[1] === 0x0db8) {
    return true;
  }

  return false;
}

export function stripIpDecorations(rawIp) {
  let s = String(rawIp || "").trim();
  if (s.startsWith("[") && s.endsWith("]")) {
    s = s.slice(1, -1);
  }
  const zoneIdx = s.indexOf("%");
  if (zoneIdx !== -1) {
    s = s.slice(0, zoneIdx);
  }
  return s;
}

export function isBlockedIp(rawIp) {
  const ip = stripIpDecorations(rawIp);
  const version = net.isIP(ip);
  if (version === 4) {
    return isBlockedIpv4(ip);
  }
  if (version === 6) {
    return isBlockedIpv6(ip);
  }
  return true;
}

async function lookupWithSignal(hostname, lookupFn, signal) {
  if (signal?.aborted) {
    throw signal.reason || new DOMException("The operation was aborted", "AbortError");
  }

  const lookupPromise = Promise.resolve(lookupFn(hostname, { all: true }));
  if (!signal) {
    return lookupPromise;
  }

  return new Promise((resolve, reject) => {
    const onAbort = () => {
      reject(signal.reason || new DOMException("The operation was aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    lookupPromise.then(
      (res) => {
        signal.removeEventListener("abort", onAbort);
        resolve(res);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      }
    );
  });
}

export async function resolveAndValidateHost(hostname, lookupFn = dns.lookup, signal) {
  const cleanedHost = stripIpDecorations(String(hostname || "").trim().toLowerCase()).replace(
    /\.+$/,
    ""
  );

  if (!cleanedHost) {
    throw new InvalidUrlError("Missing URL hostname");
  }

  if (
    cleanedHost === "localhost" ||
    cleanedHost.endsWith(".localhost") ||
    cleanedHost.endsWith(".local")
  ) {
    throw new SsrfError("Blocked unsafe URL target");
  }

  const literalVersion = net.isIP(cleanedHost);
  if (literalVersion !== 0) {
    if (isBlockedIp(cleanedHost)) {
      throw new SsrfError("Blocked unsafe URL target");
    }
    return [{ address: cleanedHost, family: literalVersion }];
  }

  const records = await lookupWithSignal(cleanedHost, lookupFn, signal);
  const list = Array.isArray(records) ? records : records ? [records] : [];

  if (list.length === 0) {
    throw new SsrfError("Blocked unsafe URL target");
  }

  for (const rec of list) {
    const addr = typeof rec === "string" ? rec : rec?.address;
    if (!addr || isBlockedIp(addr)) {
      throw new SsrfError("Blocked unsafe URL target");
    }
  }

  return list;
}

function parseHttpUrl(rawUrl) {
  const input = String(rawUrl || "").trim();
  if (!input) {
    throw new InvalidUrlError("Missing url parameter");
  }

  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    throw new InvalidUrlError("Invalid URL");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new InvalidUrlError("Invalid URL protocol");
  }

  if (parsed.username || parsed.password) {
    throw new InvalidUrlError("URL credentials are not allowed");
  }

  return parsed;
}

function buildFallbackTitle(parsedUrl) {
  const host = String(parsedUrl?.hostname || "link")
    .replace(/^www\./i, "")
    .trim();
  return `${host || "link"} item`;
}

function buildFallbackResult(parsedUrl) {
  return {
    title: buildFallbackTitle(parsedUrl),
    image: null,
    price: null,
    url: parsedUrl.toString(),
    fallback: true,
  };
}

function parsePriceValue(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw > 0 ? Number(raw.toFixed(2)) : null;
  }
  const str = String(raw).trim();
  if (!str) return null;
  const match = str.replace(/,/g, "").match(/(\d+(?:\.\d{1,2})?)/);
  if (!match) return null;
  const val = Number(match[1]);
  return Number.isFinite(val) && val > 0 ? Number(val.toFixed(2)) : null;
}

function extractPriceFromJsonLd($) {
  const scripts = $('script[type="application/ld+json"]');
  for (let i = 0; i < scripts.length; i++) {
    const rawText = $(scripts[i]).text().trim();
    if (!rawText) continue;
    try {
      const parsed = JSON.parse(rawText);
      const candidates = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.["@graph"])
        ? parsed["@graph"]
        : [parsed];
      for (const item of candidates) {
        const offers = item?.offers;
        if (!offers) continue;
        const offerList = Array.isArray(offers) ? offers : [offers];
        for (const offer of offerList) {
          const price = parsePriceValue(offer?.price ?? offer?.lowPrice);
          if (price !== null) return price;
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }
  return null;
}

function sanitizeImageUrl(rawImage, baseUrl) {
  const candidate = String(rawImage || "").trim();
  if (!candidate) return null;
  try {
    const resolved = new URL(candidate, baseUrl);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") {
      return null;
    }
    return resolved.toString();
  } catch {
    return null;
  }
}

function parseMetadataFromHtml(html, finalUrl) {
  const $ = cheerio.load(html);

  const rawTitle =
    $('meta[property="og:title"]').attr("content") ||
    $('meta[name="twitter:title"]').attr("content") ||
    $("title").first().text() ||
    "";
  const cleanTitle = rawTitle.replace(/\s+/g, " ").trim().slice(0, 160);

  const rawImage =
    $('meta[property="og:image"]').attr("content") ||
    $('meta[property="og:image:secure_url"]').attr("content") ||
    $('meta[name="twitter:image"]').attr("content") ||
    $('meta[name="twitter:image:src"]').attr("content") ||
    "";
  const image = sanitizeImageUrl(rawImage, finalUrl);

  const rawPrice =
    $('meta[property="product:price:amount"]').attr("content") ||
    $('meta[property="og:price:amount"]').attr("content") ||
    $('[itemprop="price"]').attr("content") ||
    $('[itemprop="price"]').first().text() ||
    null;

  const price = parsePriceValue(rawPrice) ?? extractPriceFromJsonLd($);

  return {
    title: cleanTitle || buildFallbackTitle(finalUrl),
    image,
    price,
    url: finalUrl.toString(),
    fallback: false,
  };
}

async function readBodyWithCap(res, maxBytes, signal) {
  if (!res.body || typeof res.body.getReader !== "function") {
    const text = await res.text();
    if (signal?.aborted) {
      return null;
    }
    if (Buffer.byteLength(text, "utf8") > maxBytes) {
      return null;
    }
    return text;
  }

  const reader = res.body.getReader();
  const chunks = [];
  let totalBytes = 0;

  const onAbort = () => {
    reader.cancel().catch(() => {});
  };
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    while (true) {
      if (signal?.aborted) {
        await reader.cancel().catch(() => {});
        return null;
      }
      const { done, value } = await reader.read();
      if (signal?.aborted) {
        await reader.cancel().catch(() => {});
        return null;
      }
      if (done) break;
      if (!value) continue;

      if (totalBytes + value.byteLength > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }

      chunks.push(value);
      totalBytes += value.byteLength;
    }
  } finally {
    signal?.removeEventListener("abort", onAbort);
  }

  if (signal?.aborted) {
    return null;
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new TextDecoder("utf-8").decode(combined);
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export async function scrapeMetadata(rawUrl, deps = {}) {
  const timeoutMs = deps.timeoutMs ?? 3000;
  const maxRedirects = deps.maxRedirects ?? 5;
  const maxBytes = deps.maxBytes ?? 1048576;
  const fetchFn = deps.fetchFn ?? globalThis.fetch;
  const lookupFn = deps.lookupFn ?? dns.lookup;

  let currentUrl = parseHttpUrl(rawUrl);
  const signal = AbortSignal.timeout(timeoutMs);

  let redirects = 0;

  while (true) {
    try {
      await resolveAndValidateHost(currentUrl.hostname, lookupFn, signal);
    } catch (err) {
      if (err instanceof InvalidUrlError || err instanceof SsrfError) {
        throw err;
      }
      return buildFallbackResult(currentUrl);
    }

    let res;
    try {
      res = await fetchFn(currentUrl.toString(), {
        redirect: "manual",
        signal,
        headers: {
          "User-Agent": "GiftyBot/1.0 (+metadata)",
          Accept: "text/html,application/xhtml+xml",
        },
      });
    } catch (err) {
      if (err instanceof InvalidUrlError || err instanceof SsrfError) {
        throw err;
      }
      return buildFallbackResult(currentUrl);
    }

    if (REDIRECT_STATUSES.has(res.status)) {
      await res.body?.cancel?.().catch(() => {});
      const location = res.headers?.get?.("location");
      if (!location) {
        return buildFallbackResult(currentUrl);
      }

      if (redirects >= maxRedirects) {
        throw new SsrfError("Blocked unsafe URL target");
      }

      let nextUrl;
      try {
        nextUrl = new URL(location, currentUrl);
      } catch {
        throw new InvalidUrlError("Invalid redirect URL");
      }

      if (nextUrl.protocol !== "http:" && nextUrl.protocol !== "https:") {
        throw new InvalidUrlError("Invalid URL protocol");
      }
      if (nextUrl.username || nextUrl.password) {
        throw new InvalidUrlError("URL credentials are not allowed");
      }

      currentUrl = nextUrl;
      redirects += 1;
      continue;
    }

    if (!res.ok) {
      await res.body?.cancel?.().catch(() => {});
      return buildFallbackResult(currentUrl);
    }

    const contentType = String(res.headers?.get?.("content-type") || "").toLowerCase();
    if (
      contentType &&
      !contentType.includes("text/html") &&
      !contentType.includes("application/xhtml+xml")
    ) {
      await res.body?.cancel?.().catch(() => {});
      return buildFallbackResult(currentUrl);
    }

    try {
      const html = await readBodyWithCap(res, maxBytes, signal);
      if (html === null) {
        return buildFallbackResult(currentUrl);
      }
      return parseMetadataFromHtml(html, currentUrl);
    } catch (err) {
      if (err instanceof InvalidUrlError || err instanceof SsrfError) {
        throw err;
      }
      return buildFallbackResult(currentUrl);
    }
  }
}
