# Draft Devpost submission copy

## Tagline

Turn any ordinary website into a permissioned, discoverable, agent-ready service in minutes.

## Problem

The agentic web cannot scale if every business has to rebuild its website as a proprietary AI product. Restaurants, hotels, venues, clinics, and local services already have pages, forms, catalogs, policies, and booking intent — but no safe, standard way to publish those capabilities to independent agents.

## Solution

Agentic Web in a Box is developer infrastructure for the open agentic web. It scans an ordinary public website, extracts evidence-backed capability candidates, generates conforming agent-network JSON, packages a browser runtime, issues a cryptographically signed experimental Agent Passport, and publishes discovery metadata. Website owners can inspect and edit every generated artifact before export.

The included public federation proof shows why this matters: independent bakery, hotel, and event websites cooperate on one complex weekend-planning task from distinct HTTPS origins. Each peer is contacted only after explicit user consent. Public reads and deterministic quotes cross boundaries; reservations, orders, private context, and write authority stay on the owning origin.

## What makes it different

- **Infrastructure, not a chatbot:** scanner, interactive evidence map, visual/raw JSON workbench, runtime packaging, signed passport, discovery metadata, command palette, and federation proof in one flow.
- **Conformance-first:** generated artifacts are validated with the browser runtime kernel before export.
- **Consent and safety are visible:** users see every cross-origin contact before it happens; a write-boundary laboratory shows exactly which actions peers cannot invoke.
- **Evidence over hallucination:** capabilities are tagged as observed, inferred, unsupported, or requiring human configuration, with extracted DOM evidence available for inspection.
- **Owner-approved form conversion:** forms become executable only when the owning site explicitly opts in with `data-agentic-action`; the generated action stays same-origin, schema-validated, browser-confirmed, and receipted.
- **Real permission boundary demo:** bakery/hotel/event quote reads federate after consent, while reservation writes execute only after human confirmation on the owning origin and produce an audit receipt with a payload hash.
- **Signed Agent Passport:** generated passports include ECDSA P-256 artifact-integrity proofs and browser-visible verification badges. This is experimental self-attestation, not a trust-root claim.
- **Classic minimal product interface:** the scanner workbench uses a neutral editorial visual system focused on evidence, artifacts, validation, and export rather than decorative demo chrome.
- **Zero-key deterministic demo:** judges can run the federated proof without sharing an LLM key, while BYOK remains available.
- **Open web native:** agents execute in the browser using ordinary web technology rather than a closed server-side orchestration silo.

## Public demo

Durable public Netlify origins:

- Scanner/workbench platform: https://awiab-platform-dec15.netlify.app/
- Generated live form-action proof: https://awiab-sample-dec15.netlify.app/
- Mission control: https://awiab-hub-dec15.netlify.app/
- Bakery: https://awiab-bakery-dec15.netlify.app/
- Hotel: https://awiab-hotel-dec15.netlify.app/
- Events: https://awiab-event-dec15.netlify.app/

The same origins are recorded with deploy IDs in `docs/public-deployment.json`. Public validation passed across both product layers: the serverless scanner/workbench showed conformance checks passing, 4 capability candidates, 18 evidence nodes, signed-passport verification, and compiled owner-approved actions; the generated public sample executed `reserve_workshop_seat` in-browser after explicit review and received durable Netlify Blobs receipt `WS-8ECBEE1366` with `persisted: true`; federation completed with three explicit consent approvals, a `$248.00` grounded plan under the `$300.00` budget, 3/3 write-boundary checks good, and no browser console errors.

## Demo flow for the two-minute video

1. Show the classic minimal landing page and scan a suitable public website.
2. Load the owned sample scan, open the interactive evidence map, and highlight the evidence behind a capability.
3. Show compiled owner-approved form actions, network JSON, manifest, validation pass, signed passport badge, and regenerated export.
4. Switch to public Weekend Mission Control.
5. Run the complex mission and approve each peer consent card.
6. Show bakery, hotel, and event agents returning grounded quotes in one $248 plan under the $300 budget.
7. Inspect public bridge permissions and show that irreversible writes are not exposed to peers.
8. On the bakery origin, confirm one local demo reservation and show the audit receipt.
9. Show the generated same-origin form action proof and receipt.
10. End on the boundary statement: no preorder, reservation, ticket, private context, or key crossed an origin.

## Draft short description

Agentic Web in a Box turns ordinary websites into discoverable, interoperable, agent-ready services. It scans public website structure, generates conforming capability/network JSON, compiles explicitly owner-approved form actions, packages a browser runtime, and adds a signed experimental Agent Passport and discovery metadata. A public four-origin demo shows independent bakery, hotel, and event agents cooperating on one permissioned weekend-planning task: quote-only capabilities cross boundaries after explicit consent, while writes and private context remain on each owning site.
