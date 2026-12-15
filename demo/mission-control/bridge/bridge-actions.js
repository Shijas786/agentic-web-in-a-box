import { MISSION } from "../script.js";

class BridgeActions {
  static registerActions(actions) {
    actions.register({
      name: "get_mission_state",
      description: "Read the public mission-control demo query, peer network URLs, and permission boundaries. Changes nothing and exposes no visitor state.",
      effect: "read",
      availability: "bridge",
      callerOrigins: ["*"],
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => ({ ok: true, ...MISSION, note: "Public bridge state; local audit history is not exposed." }),
    });
  }
}

export const registerActions = BridgeActions.registerActions;
