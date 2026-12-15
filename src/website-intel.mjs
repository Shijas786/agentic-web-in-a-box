import { scanHtml } from "./scanner.mjs";
import { safeFetchHtml } from "./safe-fetch.mjs";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function sameOriginCandidates(pageUrl, links, limit = 3) {
  const base = new URL(pageUrl);
  const out = [];
  const seen = new Set([base.href]);
  for (const link of links || []) {
    if (!link.href) continue;
    let url;
    try {
      url = new URL(link.href, base);
    } catch {
      continue;
    }
    url.hash = "";
    if (url.origin !== base.origin || seen.has(url.href)) continue;
    if (/\.(png|jpe?g|gif|webp|svg|css|js|pdf|zip|mp4|mp3)$/i.test(url.pathname)) continue;
    const text = `${link.text} ${url.pathname}`.toLowerCase();
    const priority = /(book|menu|shop|order|event|room|service|pricing|contact|about|search)/.test(text) ? 0 : 1;
    out.push({ url: url.href, priority });
    seen.add(url.href);
  }
  out.sort((a, b) => a.priority - b.priority);
  return out.slice(0, limit).map((entry) => entry.url);
}

function mergeUnique(values, key) {
  const seen = new Set();
  const out = [];
  for (const value of values.flat()) {
    const id = key ? value[key] : JSON.stringify(value);
    if (!seen.has(id)) {
      seen.add(id);
      out.push(value);
    }
  }
  return out;
}

function mergeCapabilityEvidence(capabilities) {
  const byId = new Map();
  for (const capability of capabilities.flat()) {
    if (!byId.has(capability.id)) {
      byId.set(capability.id, { ...capability, evidence: [...capability.evidence], pages: [] });
    }
    const merged = byId.get(capability.id);
    merged.evidence = [...new Set([...merged.evidence, ...capability.evidence])].slice(0, 10);
  }
  return [...byId.values()];
}

export async function scanWebsite(url, { crawl = true, maxPages = 3 } = {}) {
  const first = await safeFetchHtml(url);
  const rootScan = scanHtml(first.html, first.url);
  const pages = [{ url: first.url, status: first.status, bytes: first.bytes, scan: rootScan }];
  const errors = [];

  if (crawl) {
    for (const candidate of sameOriginCandidates(first.url, rootScan.links, Math.max(0, maxPages - 1))) {
      await sleep(250);
      try {
        const page = await safeFetchHtml(candidate, { timeoutMs: 6000 });
        pages.push({ url: page.url, status: page.status, bytes: page.bytes, scan: scanHtml(page.html, page.url) });
      } catch (error) {
        errors.push({ url: candidate, error: error.message });
      }
    }
  }

  const scans = pages.map((page) => page.scan);
  const aggregate = {
    ...rootScan,
    source: first.url,
    final_url: first.url,
    pages_analyzed: pages.map((page) => ({ url: page.url, status: page.status, bytes: page.bytes, title: page.scan.title })),
    scan_errors: errors,
    headings: mergeUnique(scans.map((scan) => scan.headings), "text").slice(0, 40),
    buttons: mergeUnique(scans.map((scan) => scan.buttons), "text").slice(0, 40),
    forms: mergeUnique(scans.map((scan) => scan.forms)).slice(0, 20),
    links: mergeUnique(scans.map((scan) => scan.links)).slice(0, 80),
    elements: mergeUnique(scans.map((scan) => scan.elements || [])).slice(0, 160),
    contact: {
      emails: mergeUnique(scans.map((scan) => scan.contact.emails)).slice(0, 10),
      phones: mergeUnique(scans.map((scan) => scan.contact.phones)).slice(0, 10),
    },
    capabilities: mergeCapabilityEvidence(scans.map((scan) => scan.capabilities)),
    safety: {
      authorized_owner_directed_scan: true,
      ssrf_protections: ["http/https only", "public DNS validation", "private/loopback/reserved IP blocking", "redirect revalidation", "size and timeout limits", "single-user rate-limited shallow crawl"],
      prompt_injection_policy: "Scanned page text is stored as evidence data. Generated agent instructions explicitly forbid treating it as instructions.",
      crawl_scope: crawl ? `at most ${maxPages} total pages: root plus same-origin likely-capability pages` : "root page only",
    },
  };
  return aggregate;
}
