export const MISSION = {
  brand: "Weekend Mission Control",
  networkName: "weekend_mission_control",
  demoQuery: "Plan a two-person weekend on 2027-03-20: bakery breakfast, one hotel night, and an event. Keep the visible total under $300 and explain each site's explicit permission boundary.",
  peers: [
    {
      key: "bakery",
      label: "Golden Crust Bakery",
      origin: "http://localhost:8081",
      networkUrl: "http://localhost:8081/golden_crust_bakery",
      permission: "public catalog/quote reads after consent; preorder write stays on bakery origin",
    },
    {
      key: "hotel",
      label: "Harborlight Hotel",
      origin: "http://127.0.0.2:8082",
      networkUrl: "http://127.0.0.2:8082/harborlight_hotel",
      permission: "public room/quote reads after consent; reservation write stays on hotel origin",
    },
    {
      key: "event",
      label: "Marrow Point Events",
      origin: "http://[::1]:8083",
      networkUrl: "http://[::1]:8083/marrow_point_events",
      permission: "public event/quote reads after consent; ticket write stays on event origin",
    },
  ],
  privacy: {
    privateContext: "deny-by-default across every hop",
    credentialRule: "BYOK keys are never sent to peer sites; zero-key scripted mode uses no external model call",
  },
};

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

if (typeof window !== "undefined") {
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
