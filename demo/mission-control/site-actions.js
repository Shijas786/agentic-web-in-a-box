import { App } from "./script.js";

class SiteActions {
  static registerActions(actions) {
    actions.register({
      name: "get_mission_state",
      description: "Read the mission-control demo query, exact peer network URLs, per-peer permission boundaries, private-context policy, credential rule, and local audit state. Changes nothing.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.readState(),
    });
  }
}

export const registerActions = SiteActions.registerActions;
