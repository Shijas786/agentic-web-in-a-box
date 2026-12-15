export const SITE = {
  "key": "hotel",
  "brand": "Harborlight Hotel",
  "networkName": "harborlight_hotel",
  "frontAgent": "hotel_assistant",
  "vertical": "hotel",
  "tagline": "A small waterfront hotel with quiet rooms, flexible workspaces, and harbor views.",
  "address": "7 Lantern Quay, Marrow Point",
  "phone": "555-0147",
  "hours": "Front desk staffed 24 hours; check-in from 3:00 pm",
  "color": "#1d4ed8",
  "confirmationPrefix": "HHL",
  "labels": {
    "unitLabel": "nights",
    "unitSingular": "night",
    "capacityNoun": "rooms",
    "actionLabel": "stay reservation"
  },
  "rules": {
    "maxUnits": 7,
    "serviceFeeCents": 1200,
    "notice": "Demo rates include a fixed service fee and no taxes."
  },
  "facts": [
    "Step-free access is available in two room types.",
    "Breakfast is served 7:00 am–10:30 am.",
    "The demo inventory resets when the browser tab refreshes."
  ],
  "items": [
    {
      "id": "harbor-double",
      "name": "Harbor Double",
      "description": "Queen bed, blackout curtains, rainfall shower, and partial harbor view.",
      "priceCents": 14500,
      "capacity": 6,
      "maxGuests": 2,
      "tags": [
        "step-free option",
        "breakfast included",
        "harbor view"
      ]
    },
    {
      "id": "loft-family",
      "name": "Loft Family Room",
      "description": "King bed plus two bunks, a small table, and extra sound insulation.",
      "priceCents": 18900,
      "capacity": 4,
      "maxGuests": 4,
      "tags": [
        "family",
        "quiet wing",
        "breakfast included"
      ]
    },
    {
      "id": "studio-work",
      "name": "Studio Work Suite",
      "description": "King bed, sit-stand desk, fast Wi-Fi, and a small meeting nook.",
      "priceCents": 17200,
      "capacity": 5,
      "maxGuests": 2,
      "tags": [
        "workation",
        "fast Wi-Fi",
        "step-free option"
      ]
    }
  ],
  "origin": "https://challenge-tune-breath-olympics.trycloudflare.com"
};
