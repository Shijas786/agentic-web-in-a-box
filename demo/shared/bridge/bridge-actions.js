import { SITE } from "../site-config.js";
import { itemIds, validateQuote } from "../catalog-core.js";

class BridgeActions {
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register(BridgeActions.readStateAction());
    actions.register(BridgeActions.quoteOptionAction());
  }

  static readStateAction() {
    return {
      name: "get_site_state",
      description: `Read ${SITE.brand}'s public catalog, prices, capacity, rules, address, hours and facts. This bridge exposes only public data and changes nothing.`,
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => ({
        ok: true,
        site: {
          brand: SITE.brand,
          vertical: SITE.vertical,
          tagline: SITE.tagline,
          address: SITE.address,
          phone: SITE.phone,
          hours: SITE.hours,
          facts: SITE.facts,
        },
        labels: SITE.labels,
        rules: SITE.rules,
        items: SITE.items,
        demo: true,
        note: "Public bridge state: visitor-specific reservations are intentionally not exposed.",
      }),
    };
  }

  static quoteOptionAction() {
    return {
      name: "quote_option",
      description: `Quote one public ${SITE.vertical} option without changing anything. Checks static demo capacity and exact price. Visitor-specific reservations are outside this public bridge.`,
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["itemId", "date", "units"],
        properties: {
          itemId: { type: "string", enum: itemIds(SITE) },
          date: { type: "string", format: "date" },
          units: { type: "integer", minimum: 1, maximum: SITE.rules.maxUnits },
          guests: { type: "integer", minimum: 1, maximum: 20 },
        },
      },
      execute: (args) => validateQuote(SITE, args, []),
    };
  }
}

export const registerActions = BridgeActions.registerActions;
