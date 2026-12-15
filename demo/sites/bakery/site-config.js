export const SITE = {
  "key": "bakery",
  "brand": "Golden Crust Bakery",
  "networkName": "golden_crust_bakery",
  "frontAgent": "bakery_assistant",
  "vertical": "bakery",
  "tagline": "Morning boxes, celebration cakes, and pickup catering baked in small batches.",
  "address": "42 Miller Lane, Marrow Point",
  "phone": "555-0114",
  "hours": "Tuesday–Sunday, 7:00 am–3:00 pm",
  "color": "#b45309",
  "confirmationPrefix": "GCB",
  "labels": {
    "unitLabel": "boxes",
    "unitSingular": "box",
    "capacityNoun": "boxes",
    "actionLabel": "preorder"
  },
  "rules": {
    "maxUnits": 12,
    "serviceFeeCents": 0,
    "notice": "Orders are demo reservations only; real fulfillment requires owner integration."
  },
  "facts": [
    "Uses a shared kitchen with wheat, dairy, eggs, and nuts.",
    "Large catering boxes need 48 hours notice in a real deployment.",
    "The demo inventory resets when the browser tab refreshes."
  ],
  "items": [
    {
      "id": "sunrise-box",
      "name": "Sunrise Breakfast Box",
      "description": "Four croissants, four cardamom buns, seasonal jam, and whipped butter.",
      "priceCents": 3200,
      "capacity": 18,
      "maxGuests": 8,
      "tags": [
        "vegetarian",
        "pickup",
        "serves 4"
      ]
    },
    {
      "id": "seeded-nordic",
      "name": "Seeded Nordic Loaf Bundle",
      "description": "Two seeded sourdough loaves with rye crisp crackers and cultured butter.",
      "priceCents": 2400,
      "capacity": 24,
      "maxGuests": 6,
      "tags": [
        "vegan option",
        "slow fermented",
        "pickup"
      ]
    },
    {
      "id": "celebration-cake",
      "name": "Mini Celebration Cake",
      "description": "Six-inch pistachio sponge with raspberry cream; message plaque included.",
      "priceCents": 5800,
      "capacity": 8,
      "maxGuests": 10,
      "tags": [
        "48h notice",
        "contains nuts",
        "celebration"
      ]
    }
  ],
  "origin": "https://sessions-pixel-benchmark-sol.trycloudflare.com"
};
