import dns from "node:dns/promises";
import net from "node:net";

function ipv4Parts(ip) {
  return ip.split(".").map((part) => Number(part));
}

export function isBlockedIp(ip) {
  const version = net.isIP(ip);
  if (version === 4) {
    const [a, b, c] = ipv4Parts(ip);
    return a === 0
      || a === 10
      || a === 127
      || (a === 100 && b >= 64 && b <= 127)
      || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168)
      || (a === 192 && b === 0)
      || (a === 192 && b === 0 && c === 2)
      || (a === 198 && (b === 18 || b === 19))
      || (a === 198 && b === 51)
      || (a === 203 && b === 0)
      || a >= 224;
  }
  if (version === 6) {
    const normalized = ip.toLowerCase();
    if (normalized.startsWith("::ffff:")) {
      const mapped = normalized.slice(7);
      if (net.isIP(mapped) === 4) return isBlockedIp(mapped);
      return true;
    }
    return normalized === "::1" || normalized === "::" || normalized.startsWith("fe80") || normalized.startsWith("fc") || normalized.startsWith("fd") || normalized.startsWith("ff") || normalized.startsWith("2001:db8");
  }
  return true;
}

export async function assertPublicHttpUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Enter a valid absolute http:// or https:// URL.");
  }
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Only http:// and https:// URLs are supported.");
  if (url.username || url.password) throw new Error("URLs with embedded credentials are not scanned.");
  const host = url.hostname.toLowerCase();
  if (["localhost", "localhost.localdomain"].includes(host) || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("Local and private hostnames are not scanned.");
  }
  const addresses = net.isIP(host) ? [host] : await dns.lookup(host, { all: true, verbatim: true }).then((rows) => rows.map((row) => row.address));
  if (!addresses.length) throw new Error("The host has no public DNS address.");
  for (const address of addresses) {
    if (isBlockedIp(address)) throw new Error("The scanner refuses private, loopback, link-local, multicast, and reserved network addresses.");
  }
  return url;
}

export async function safeFetchHtml(value, { maxBytes = 1_500_000, timeoutMs = 8000, redirects = 4 } = {}) {
  let url = await assertPublicHttpUrl(value);
  for (let hop = 0; hop <= redirects; hop += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await fetch(url, {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "user-agent": "AgenticWebInABox/0.1 (+https://github.com/Shijas786/agentic-web-in-a-box; owner-directed capability scan)",
          accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
        },
      });
    } finally {
      clearTimeout(timeout);
    }
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location) throw new Error(`Redirect ${response.status} had no location.`);
      url = await assertPublicHttpUrl(new URL(location, url).href);
      continue;
    }
    if (!response.ok) throw new Error(`The website answered HTTP ${response.status}.`);
    const type = response.headers.get("content-type") || "";
    if (type && !/text\/html|application\/xhtml\+xml|text\/plain/i.test(type)) {
      throw new Error(`The URL returned ${type}, not HTML.`);
    }
    const length = Number(response.headers.get("content-length") || 0);
    if (length > maxBytes) throw new Error("The page is too large for the safe scanner.");
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > maxBytes) throw new Error("The page exceeded the scanner size limit.");
    return {
      url: url.href,
      status: response.status,
      contentType: type,
      html: new TextDecoder().decode(buffer),
      bytes: buffer.byteLength,
    };
  }
  throw new Error("Too many redirects.");
}
