# Agentic Web in a Box

Open Agentic Web Challenge entry: convert ordinary websites into interoperable, permissioned agentic services.

## Quick start

```bash
npm test
npm run demo
```

Open mission control at `http://127.0.0.1:8080/` and approve the three peer-consent cards. Peer origins are `http://localhost:8081/`, `http://127.0.0.2:8082/`, and `http://[::1]:8083/`.

Scanner/workbench:

```bash
npm run platform
```

Open `http://127.0.0.1:8099/` and click **Load owned sample scan** or scan a public website.

CLI:

```bash
node bin/agentify-scan.mjs <public-url-or-html-file> --out <directory> [--name network_name] [--no-crawl] [--origin http://127.0.0.1:8090]
```

For local HTML files, `--origin` declares the owning origin where the generated bundle will be deployed. Owner-opt-in forms using `data-agentic-action` compile into same-origin, browser-confirmed actions; ordinary forms remain review candidates.

## Validation

```bash
npm test       # dependency-free unit/conformance tests
npm run test:e2e
```

The E2E validates the four-origin federation, consent boundaries, write isolation, generated form-to-action compilation, exact human review payload, same-origin write execution, and persistent simulated receipt.

## Durable deployment

```bash
NETLIFY_AUTH_TOKEN=... npm run deploy:netlify -- --suffix <unique-suffix>
NETLIFY_AUTH_TOKEN=... npm run deploy:platform-netlify
NETLIFY_AUTH_TOKEN=... npm run deploy:sample-netlify
```

This creates four independent Netlify HTTPS origins, rebuilds the federation for those exact origins, deploys them, deploys the serverless-backed scanner platform, deploys the generated form-action proof, and writes `docs/public-deployment.json`.

Read [docs/architecture-and-conformance.md](docs/architecture-and-conformance.md) for the threat model, conformance matrix, boundaries, screenshots, and kill/continue recommendation. Draft Devpost copy is in [docs/submission-copy.md](docs/submission-copy.md).
