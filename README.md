# ☕ Cafe & Restaurant Finder (India Edition) 🇮🇳

Sniff out the coziest cafes, tastiest restaurants, dhabas, sweet shops, bakeries, and chai stalls near you!

## ✨ Features
- **All-India Coverage**: Dual-engine search (OpenStreetMap Nominatim Bounded POI Search + Photon + Overpass) works across all metro cities, Tier-2/Tier-3 towns, and local colonies.
- **Smart Geocoding**: Search by city, colony, area, street, or 6-digit Indian PIN code (e.g. `560034`, `Boring Road Patna`, `FC Road Pune`, `Hazratganj Lucknow`, `Model Town Ludhiana`).
- **Comprehensive Indian Categories**: Auto-classifies cafes ☕, restaurants 🍽️, dhabas 🥘, fast food 🍔, bakeries 🧁, sweet shops 🍬, tea stalls 🫖, juice bars 🧃, and ice cream parlours 🍦.
- **Indian Dining Filters**: Filter by 🥬 Vegetarian, 🛵 Delivery, 📶 Wi-Fi, 🌳 Outdoor Seating, 🕒 Open Now, or specific Eatery Type.
- **Cutesy Cartoon Theme**: Handcrafted cute UI with awnings, pastel cards, interactive map pins, custom star ratings, and CSV export.

## 🚀 Run
```bash
python -m http.server 8000
```
Then open `http://localhost:8000` in your browser.

## 🧪 Tests
```bash
node test.js
```
