export const SITE = {
  "key": "event",
  "brand": "Marrow Point Events",
  "networkName": "marrow_point_events",
  "frontAgent": "events_assistant",
  "vertical": "event",
  "tagline": "Ticketed workshops, small concerts, and local food events around the harbor.",
  "address": "The Old Net Loft, 3 Fish Quay, Marrow Point",
  "phone": "555-0162",
  "hours": "Box office Wednesday–Saturday, 10:00 am–6:00 pm",
  "color": "#7c3aed",
  "confirmationPrefix": "MPE",
  "labels": {
    "unitLabel": "tickets",
    "unitSingular": "ticket",
    "capacityNoun": "seats",
    "actionLabel": "ticket reservation"
  },
  "rules": {
    "maxUnits": 8,
    "serviceFeeCents": 300,
    "notice": "Demo ticket reservations are not valid for admission."
  },
  "facts": [
    "Most venues are within a ten-minute walk of Harborlight Hotel.",
    "Accessible seating is available for every listed event.",
    "The demo inventory resets when the browser tab refreshes."
  ],
  "items": [
    {
      "id": "harbor-jazz",
      "name": "Harbor Jazz Evening",
      "description": "A seated small-ensemble concert with local wines and soft seating.",
      "priceCents": 2800,
      "capacity": 60,
      "maxGuests": 6,
      "tags": [
        "evening",
        "indoor",
        "accessible seating"
      ]
    },
    {
      "id": "bread-workshop",
      "name": "Fermentation Workshop",
      "description": "Hands-on sourdough class with a take-home starter and recipe cards.",
      "priceCents": 4200,
      "capacity": 16,
      "maxGuests": 4,
      "tags": [
        "hands-on",
        "afternoon",
        "food"
      ]
    },
    {
      "id": "maker-market",
      "name": "Night Maker Market",
      "description": "Timed-entry ticket for local design stalls, demos, and street food.",
      "priceCents": 1200,
      "capacity": 120,
      "maxGuests": 8,
      "tags": [
        "family",
        "evening",
        "outdoor"
      ]
    }
  ],
  "origin": "https://maine-crucial-confidence-hammer.trycloudflare.com"
};
