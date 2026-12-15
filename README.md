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

Open `http://127.0.0.1:8099/`.

CLI:

```bash
node bin/agentify-scan.mjs <public-url-or-html-file> --out <directory> [--name network_name] [--no-crawl]
```

Read [docs/architecture-and-conformance.md](docs/architecture-and-conformance.md) for the threat model, conformance matrix, current boundaries, screenshots, and kill/continue recommendation. Draft Devpost copy is in [docs/submission-copy.md](docs/submission-copy.md).
