import { MISSION_CONFIG } from "./mission-config.js";

export const MISSION = MISSION_CONFIG;

class MissionPage {
  constructor() {
    this.version = 0;
    this.auditLog = [];
  }

  readState() {
    return {
      ok: true,
      ...MISSION,
      version: this.version,
      auditLog: this.auditLog.map((entry) => ({ ...entry })),
      instructions: "Use peer networks for grounded quotes. Quote only unless the visitor explicitly asks for a reservation on the owning site.",
    };
  }

  recordAudit(entry) {
    this.auditLog.push({ at: new Date().toISOString(), ...entry });
    this.version += 1;
    return { ok: true, version: this.version };
  }
}

export class App {
  static page = new MissionPage();
}

async function inspectBoundary(peer) {
  const response = await fetch(`${peer.origin}/bridge/capabilities.json`, { cache: "no-store" });
  if (!response.ok) throw new Error(`${peer.label} answered HTTP ${response.status}`);
  const capabilities = await response.json();
  const exposed = capabilities.exposed_to_peers || [];
  const blocked = capabilities.not_exposed_to_peers || [];
  const writeLeak = exposed.some((action) => /reservation|order|ticket|write|create/i.test(action.name));
  return { capabilities, exposed, blocked, writeLeak };
}

function renderBoundaryResults(results) {
  const target = document.querySelector("#boundary-results");
  if (!target) return;
  target.innerHTML = results.map(({ peer, result, error }) => {
    if (error) return `<article class="boundary-card bad"><h3>${peer.label}</h3><p>${error}</p></article>`;
    const exposed = result.exposed.map((action) => `<li><strong>${action.name}</strong><span>${action.effect} · ${action.data_class}</span></li>`).join("");
    const blocked = result.blocked.map((action) => `<li><strong>${action.name}</strong><span>${action.reason}</span></li>`).join("");
    return `<article class="boundary-card ${result.writeLeak ? "bad" : "good"}">
      <div class="boundary-verdict">${result.writeLeak ? "write exposed" : "write boundary verified"}</div>
      <h3>${peer.label}</h3>
      <div class="boundary-columns"><div><h4>Exposed after consent</h4><ul>${exposed}</ul></div><div><h4>Not exposed to peers</h4><ul>${blocked}</ul></div></div>
    </article>`;
  }).join("");
}

function wireBoundaryLab() {
  const button = document.querySelector("#inspect-boundaries");
  const target = document.querySelector("#boundary-results");
  if (!button || !target) return;
  button.addEventListener("click", async () => {
    button.disabled = true;
    target.innerHTML = "<span>Checking public bridge capability declarations…</span>";
    const results = [];
    for (const peer of MISSION.peers) {
      try {
        results.push({ peer, result: await inspectBoundary(peer) });
      } catch (error) {
        results.push({ peer, error: error.message });
      }
    }
    renderBoundaryResults(results);
    button.disabled = false;
  });
}

if (typeof window !== "undefined") {
  const bakeryLink = document.querySelector(".boundary-link");
  if (bakeryLink) bakeryLink.href = MISSION.peers[0].origin;
  wireBoundaryLab();
  const query = document.querySelector("#example-query");
  if (query) query.textContent = MISSION.demoQuery;
  const peerList = document.querySelector("#peer-list");
  if (peerList) {
    for (const peer of MISSION.peers) {
      const item = document.createElement("li");
      item.innerHTML = `<strong>${peer.label}</strong><span>${peer.permission}</span>`;
      peerList.append(item);
    }
  }
}
