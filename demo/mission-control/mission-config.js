export const MISSION_CONFIG = {
  "brand": "Weekend Mission Control",
  "networkName": "weekend_mission_control",
  "demoQuery": "Plan a two-person weekend on 2027-03-20: bakery breakfast, one hotel night, and an event. Keep the visible total under $300 and explain each site's explicit permission boundary.",
  "peers": [
    {
      "key": "bakery",
      "label": "Golden Crust Bakery",
      "origin": "https://sessions-pixel-benchmark-sol.trycloudflare.com",
      "networkUrl": "https://sessions-pixel-benchmark-sol.trycloudflare.com/golden_crust_bakery",
      "permission": "public catalog/quote reads after consent; preorder write stays on bakery origin"
    },
    {
      "key": "hotel",
      "label": "Harborlight Hotel",
      "origin": "https://eng-advancement-jesus-table.trycloudflare.com",
      "networkUrl": "https://eng-advancement-jesus-table.trycloudflare.com/harborlight_hotel",
      "permission": "public room/quote reads after consent; reservation write stays on hotel origin"
    },
    {
      "key": "event",
      "label": "Marrow Point Events",
      "origin": "https://maine-crucial-confidence-hammer.trycloudflare.com",
      "networkUrl": "https://maine-crucial-confidence-hammer.trycloudflare.com/marrow_point_events",
      "permission": "public event/quote reads after consent; ticket write stays on event origin"
    }
  ],
  "privacy": {
    "privateContext": "deny-by-default across every hop",
    "credentialRule": "BYOK keys are never sent to peer sites; zero-key scripted mode uses no external model call"
  }
};
