import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";

function ipv4Parts(ip) {
  return ip.split(".").map((part) => Number(part));
}

function stripIpBrackets(ip) {
  return String(ip || "").replace(/^\[/, "").replace(/\]$/, "").toLowerCase();
}

function ipv6Hextets(value) {
  let ip = stripIpBrackets(value).split("%")[0];
  if (!ip || ip.split("::").length > 2) return null;
  if (ip.includes(".")) {
    const lastColon = ip.lastIndexOf(":");
    if (lastColon < 0) return null;
    const ipv4 = ip.slice(lastColon + 1);
    if (net.isIP(ipv4) !== 4) return null;
    const [a, b, c, d] = ipv4Parts(ipv4);
    ip = `${ip.slice(0, lastColon)}:${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const compressed = ip.includes("::");
  const [leftText, rightText = ""] = ip.split("::");
  const left = leftText ? leftText.split(":") : [];
  const right = compressed && rightText ? rightText.split(":") : [];
  const count = left.length + right.length;
  if ((!compressed && count !== 8) || count > 8) return null;
  const missing = 8 - count;
  const parts = compressed ? [...left, ...Array(missing).fill("0"), ...right] : [...left, ...right];
  if (parts.length !== 8) return null;
  const out = [];
  for (const part of parts) {
    if (!/^[0-9a-f]{1,4}$/i.test(part)) return null;
    out.push(Number.parseInt(part, 16));
  }
  return out;
}

function embeddedIpv4FromHextets(parts, firstIndex) {
  if (!parts) return null;
  const value = ((parts[firstIndex] << 16) | parts[firstIndex + 1]) >>> 0;
  return `${(value >>> 24) & 255}.${(value >>> 16) & 255}.${(value >>> 8) & 255}.${value & 255}`;
}

function isBlockedIpv4(ip) {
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
    || (a === 192 && b === 88 && c === 99)
    || (a === 198 && (b === 18 || b === 19))
    || (a === 198 && b === 51)
    || (a === 203 && b === 0)
    || a >= 224;
}

function isBlockedIpv6(ip) {
  const parts = ipv6Hextets(ip);
  if (!parts) return true;
  const [h0, h1, h2, h3, h4, h5, h6, h7] = parts;
  const allZeroExceptLast = h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0;
  if (parts.every((part) => part === 0)) return true; // ::
  if (allZeroExceptLast && h6 === 0 && h7 === 1) return true; // ::1
  // IPv4-compatible and IPv4-mapped forms can bypass naive IPv4-only filters.
  if (h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0 && (h5 === 0 || h5 === 0xffff)) {
    const embedded = embeddedIpv4FromHextets(parts, 6);
    return !embedded || isBlockedIpv4(embedded) || h5 === 0xffff;
  }
  if ((h0 & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((h0 & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((h0 & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  if (h0 === 0x2001 && h1 === 0x0db8) return true; // documentation
  if (h0 === 0x2001 && h1 === 0x0000) return true; // Teredo can embed reachability policy
  if (h0 === 0x2002) return true; // 6to4 can embed IPv4 reachability policy
  if (h0 === 0x0064 && h1 === 0xff9b && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0) return true; // NAT64 embedded IPv4
  return false;
}

export function isBlockedIp(value) {
  const ip = stripIpBrackets(value);
  const version = net.isIP(ip);
  if (version === 4) return isBlockedIpv4(ip);
  if (version === 6) return isBlockedIpv6(ip);
  return true;
}

export async function resolvePublicHttpUrl(value, { allowNonstandardPorts = process.env.AGENTIC_SCAN_ALLOW_ANY_PORT === "1" } = {}) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Enter a valid absolute http:// or https:// URL.");
  }
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Only http:// and https:// URLs are supported.");
  if (url.username || url.password) throw new Error("URLs with embedded credentials are not scanned.");
  const host = stripIpBrackets(url.hostname);
  if (["localhost", "localhost.localdomain"].includes(host) || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("Local and private hostnames are not scanned.");
  }
  const defaultPort = url.protocol === "https:" ? "443" : "80";
  if (!allowNonstandardPorts && (url.port || defaultPort) !== defaultPort) {
    throw new Error("Nonstandard ports are not scanned by the public service.");
  }
  const literalVersion = net.isIP(host);
  const addresses = literalVersion ? [host] : await dns.lookup(host, { all: true, verbatim: true }).then((rows) => rows.map((row) => row.address));
  if (!addresses.length) throw new Error("The host has no public DNS address.");
  for (const address of addresses) {
    if (isBlockedIp(address)) throw new Error("The scanner refuses private, loopback, link-local, multicast, and reserved network addresses.");
  }
  return { url, addresses };
}

export async function assertPublicHttpUrl(value, options = {}) {
  return (await resolvePublicHttpUrl(value, options)).url;
}

function pinnedLookup(address) {
  const family = net.isIP(address);
  return (hostname, options, callback) => {
    if (options?.all) return callback(null, [{ address, family }]);
    return callback(null, address, family);
  };
}

function requestOnce(url, address, { maxBytes, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const host = stripIpBrackets(url.hostname);
    const request = client.request({
      protocol: url.protocol,
      hostname: host,
      port: url.port || (url.protocol === "https:" ? 443 : 80),
      path: `${url.pathname}${url.search}`,
      method: "GET",
      agent: false,
      lookup: net.isIP(host) ? undefined : pinnedLookup(address),
      servername: host,
      headers: {
        "user-agent": "AgenticWebInABox/0.1 (+https://github.com/Shijas786/agentic-web-in-a-box; owner-directed capability scan)",
        accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
      },
    });
    let settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      request.destroy();
      reject(error);
    };
    const timer = setTimeout(() => fail(new Error("The website did not answer before the scanner timeout.")), timeoutMs);
    request.on("response", (response) => {
      const chunks = [];
      let size = 0;
      response.on("data", (chunk) => {
        size += chunk.length;
        if (size > maxBytes) fail(new Error("The page exceeded the scanner size limit."));
        else chunks.push(chunk);
      });
      response.on("error", fail);
      response.on("end", () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ status: response.statusCode, headers: response.headers, buffer: Buffer.concat(chunks) });
      });
    });
    request.on("error", (error) => fail(error));
    request.end();
  });
}

async function pinnedGet(url, addresses, options) {
  let lastError = null;
  for (const address of addresses) {
    try {
      return await requestOnce(url, address, options);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error("The host could not be reached.");
}

export async function safeFetchHtml(value, { maxBytes = 1_500_000, timeoutMs = 8000, redirects = 4 } = {}) {
  let resolved = await resolvePublicHttpUrl(value);
  let url = resolved.url;
  for (let hop = 0; hop <= redirects; hop += 1) {
    const response = await pinnedGet(url, resolved.addresses, { maxBytes, timeoutMs });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.location;
      if (!location) throw new Error(`Redirect ${response.status} had no location.`);
      resolved = await resolvePublicHttpUrl(new URL(Array.isArray(location) ? location[0] : location, url).href);
      url = resolved.url;
      continue;
    }
    if (!(response.status >= 200 && response.status < 300)) throw new Error(`The website answered HTTP ${response.status}.`);
    const type = String(response.headers["content-type"] || "");
    if (type && !/text\/html|application\/xhtml\+xml|text\/plain/i.test(type)) {
      throw new Error(`The URL returned ${type}, not HTML.`);
    }
    const length = Number(response.headers["content-length"] || 0);
    if (length > maxBytes) throw new Error("The page is too large for the safe scanner.");
    return {
      url: url.href,
      status: response.status,
      contentType: type,
      html: new TextDecoder().decode(response.buffer),
      bytes: response.buffer.byteLength,
    };
  }
  throw new Error("Too many redirects.");
}
