# Agentic Web in a Box — architecture and MVP Profile 0.3 conformance

Verified against the public challenge page on 2026-12-15. The Devpost deadline is **January 11, 2027 at 16:00 UTC** (shown as Jan 11, 2027, 8:00 AM PST / 9:30 PM IST). The rules require a public open agentic website containing a public conforming `.json`, a browser runtime, a user/agent interface, optional LLM-key configuration, interaction with the website and optionally other agentic websites, a text description, screenshots, and a non-AI-generated entrant-explained video under two minutes.

## Product thesis

**Turn your website into an agent-ready service in minutes.**

Agentic Web in a Box is developer infrastructure, not a chatbot shell. It has six layers:

1. **Website intelligence engine** — safely scans a public URL or supplied HTML, crawls a bounded set of same-origin pages, extracts forms/buttons/links/headings/contact clues, and produces evidence-tagged capability candidates.
2. **Capability generator** — converts scan evidence into a Neuro SAN/Open Agentic Web network JSON, `agent-manifest.json`, `links.json`, discovery metadata, and an experimental Agent Passport.
3. **Workbench** — visual inspector plus raw JSON editors with syntax highlighting, validation errors, copy, download, and bundle export.
4. **Browser runtime** — the Apache-2.0 reference browser runtime, copied unchanged apart from packaging, executes the generated network, validates tools, applies consent-before-contact, denies private context by default, records execution traces, and supports BYOK routers.
5. **Action bridge** — a same-origin bridge exposes explicitly selected actions. Generated scan bundles expose only the immutable public snapshot. The federation demo exposes read/quote actions cross-origin while keeping reservation writes on each owning origin.
6. **Agent Passport** — an experimental signed-identity/trust extension. It is useful product surface but is **not required by MVP Profile 0.3** and is not represented as spec functionality.

## Current implementation boundary

This PR intentionally implements the smallest credible end-to-end reference first:

- Scan-generated sites are **read-only**. Write capabilities are candidates requiring human review.
- The federated demo uses deterministic catalog data and a deterministic scripted planner so the interoperability proof runs with zero keys. BYOK remains available in the runtime settings.
- Website scanning is shallow, bounded, and static. It does not claim universal compatibility with JavaScript-heavy or authenticated websites.
- Peer cooperation is demonstrated on four distinct loopback origins: mission control (`127.0.0.1:8080`), bakery (`localhost:8081`), hotel (`127.0.0.2:8082`), and events (`[::1]:8083`).

## Specification conformance matrix

| Requirement / behavior | Status | Evidence in this repo |
| --- | --- | --- |
| Public JSON describes an agent network and capabilities | Implemented | `demo/*/agent-manifest.json`, `demo/*/*.network.json`; generated in `src/scanner.mjs` |
| Browser runtime runs the network | Implemented | copied reference runtime in `runtime/` and per-site `demo/*/runtime/` |
| User interface for the network | Implemented | `platform/public/`, `demo/mission-control/index.html`, demo sites |
| Optional LLM/key configuration | Implemented by runtime | runtime BYOK settings; no key required for deterministic demo |
| Agent network interacts with its own website | Implemented | action bridge and `get_site_state` / `quote_option` actions |
| Network can interact with other agentic websites | Implemented | mission control calls bakery/hotel/event peers after consent |
| Consent before contacting a peer | Implemented by runtime | visible consent cards in `docs/screenshots/mission-flow.png` |
| Private context denied to peer requests by default | Implemented by runtime | peer requests contain public task text; passport notes deny-by-default policy |
| Explicit action permissions / irreversible write isolation | Partially implemented | writes exist only on owning origin and are not bridge-shared; richer owner UX is roadmap |
| Public conforming deployment URL | Not yet implemented | local demo works; public tunnel/hosting is next milestone |
| Public discovery metadata | Implemented locally | `.well-known/nsdeploy.json`, `.well-known/nsdeploy-agent.json`, `links.json` |
| Capability JSON visual/raw editors | Implemented | platform workbench with validation and export |
| Execution trace / audit evidence | Implemented by runtime | runtime trace graph/export; scripted run leaves structured events |
| Human approval checkpoint for peer contact | Implemented | consent cards |
| Human approval checkpoint before irreversible writes | Partially implemented | write isolation is explicit, but owner-configurable approval UX is roadmap |
| Agent Passport | Experimental extension | `agent-passport.json`; not part of MVP Profile 0.3 |
| Universal website conversion | Explicitly not claimed | scan report separates evidence, inference, unsupported/manual review states |

## Security model

- `safe-fetch` accepts only public HTTP(S) URLs, validates redirects, bounds response size/time, resolves DNS, and rejects loopback/private/link-local/multicast destinations.
- Website HTML is evidence data, never executable instruction input. Scanner output is treated as untrusted.
- Generated HTML escapes scanned copy. Generated action snapshots are JSON data modules, not executable website content.
- No generated cross-origin write is exposed. Remote peers can read public state and request deterministic quotes only.
- BYOK keys stay in the reference runtime's browser-local key flow. They are not placed in manifests, network JSON, peer requests, traces, URLs, prompts, or action arguments by this project.

Known hardening gaps for the next iteration:

- DNS resolution and connection establishment are not yet pinned to the same validated IP, so DNS rebinding/TOCTOU is not fully closed.
- IPv6 filtering is conservative but not yet a complete canonical parser.
- `robots.txt` and per-site authorization evidence capture are not yet implemented.
- The scanner does not yet execute pages in a sandboxed browser, so JavaScript-only capabilities remain unsupported rather than guessed.

## Federated proof

The mission query asks for bakery breakfast, one hotel night, and an event for two people on 2027-03-20 under $300. The browser runtime:

1. starts in mission control;
2. asks permission before contacting each independent peer;
3. fetches each peer's public manifest/network only after approval;
4. executes peer agents locally in the browser;
5. invokes only read/quote bridge actions on each owning origin;
6. returns grounded quotes totaling **$248**;
7. verifies the budget with a local auditor;
8. states that no preorder, hotel reservation, or ticket write was created.

![Federated mission](screenshots/mission-flow.png)

## Current public demo

The repository currently has a real multi-origin public proof served through Cloudflare quick tunnels:

- Mission control: https://florida-removing-fat-roughly.trycloudflare.com/
- Bakery: https://combined-long-sensors-cup.trycloudflare.com/
- Hotel: https://challenge-tune-breath-olympics.trycloudflare.com/
- Events: https://assignments-hosted-drunk-clause.trycloudflare.com/
- Product platform: https://articles-limitation-her-print.trycloudflare.com/

These are distinct HTTPS origins and the federated mission was verified end to end across them. They are session-bound temporary tunnels, not final production hosting; replace them with durable origins before submission.

Polish added after the first public proof: the product platform now uses a classic minimal neutral interface without decorative 3D homepage media or demo-showcase clutter. Demo-site artwork remains confined to the separate federation proof origins.

Recent validation evidence:

- `npm test`: 6/6 passing.
- Public mission flow: 3 explicit consents, quotes `$32 + $157 + $59`, visible total `$248`, `$52` under budget, no write invoked.
- Public write-boundary inspector: all three peers verified that `create_demo_reservation` is not exposed to peer networks.
- Bakery write flow: owner-origin confirmation produced receipt `GCB-001` with a SHA-256 payload hash.
- Agent Passport browser verification: ECDSA P-256 self-attestation badge verified.

## Local reproduction

```bash
npm install        # no external runtime dependencies today; prepares package metadata
npm test
npm run demo
```

Open `http://127.0.0.1:8080/` and use the suggested mission. Approve each consent card.

For the scanner/workbench:

```bash
npm run platform
```

Open `http://127.0.0.1:8099/`, enter a public URL, scan, validate, edit, and export a bundle.

## Kill/continue recommendation

**Continue.** The interoperability primitive is real and demonstrable now: independent networks on separate origins cooperate with consent and without leaking private context or write authority. The differentiator is not scan novelty alone; it is the combination of evidence-based capability generation, a polished developer workbench, a real conforming browser runtime, explicit cross-origin permission boundaries, and a zero-key deterministic federation proof.

The project should not yet be submitted as final. It still needs durable production hosting, a real under-two-minute human video, stronger scanner hardening, and conformance review against any later spec revision before January 2027. Public multi-origin interoperability, rich write approval UX, signed passport verification, owned scan fixture, and command-palette/mobile polish are now implemented.
