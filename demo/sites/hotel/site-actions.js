import { App } from "./script.js";
import { itemIds } from "./catalog-core.js";
import { SITE } from "./site-config.js";

function quoteProperties() {
  return {
    itemId: {
      type: "string",
      enum: itemIds(SITE),
      description: `Item id from website_get_site_state. Choose exactly one of ${itemIds(SITE).join(", ")}.`,
    },
    date: {
      type: "string",
      format: "date",
      description: "Requested date as YYYY-MM-DD.",
    },
    units: {
      type: "integer",
      minimum: 1,
      maximum: SITE.rules.maxUnits,
      description: `Number of ${SITE.labels.unitLabel}.`,
    },
    guests: {
      type: "integer",
      minimum: 1,
      maximum: 20,
      description: "Number of guests. Use 1 when the visitor does not say.",
    },
  };
}

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.readStateAction());
    actions.register(SiteActions.quoteOptionAction());
    actions.register(SiteActions.createReservationAction());
  }

  static readStateAction() {
    return {
      name: "get_site_state",
      description: `Read ${SITE.brand}'s public catalog, prices, capacity, rules, address, hours, facts, current in-page demo reservations, and the page version. Call it before answering about availability or price, and again whenever fresh state may matter.`,
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.readState(),
    };
  }

  static quoteOptionAction() {
    return {
      name: "quote_option",
      description: `Quote one ${SITE.vertical} option without changing anything. Checks the item, date, ${SITE.labels.unitLabel}, guests, remaining demo capacity, and exact total. Returns ok false with the site's reason when the request cannot be fulfilled.`,
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["itemId", "date", "units"],
        properties: quoteProperties(),
      },
      execute: (args) => App.page.quoteOption(args),
    };
  }

  static createReservationAction() {
    const properties = quoteProperties();
    properties.customerName = {
      type: "string",
      minLength: 1,
      maxLength: 80,
      description: "Name the visitor gave for this demo reservation.",
    };
    properties.email = {
      type: "string",
      minLength: 3,
      maxLength: 120,
      description: "Email the visitor gave for the demo receipt.",
    };
    properties.expectedVersion = {
      type: "integer",
      minimum: 0,
      description: "The current version from website_get_site_state in this same turn. Refuse stale state.",
    };
    return {
      name: "create_demo_reservation",
      description: `Create a simulated ${SITE.vertical} reservation. First collect every required detail and call website_get_site_state in the same turn for expectedVersion. The browser asks the visitor to confirm before this runs. No payment, email, or real fulfillment occurs.`,
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["itemId", "date", "units", "customerName", "email", "expectedVersion"],
        properties,
      },
      execute: (args) => App.page.createDemoReservation(args),
    };
  }
}

export const registerActions = SiteActions.registerActions;
