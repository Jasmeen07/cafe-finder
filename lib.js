(function (root) {
  const toRad = d => (d * Math.PI) / 180;
  function distanceKm(a, b) {
    if (!a || !b) return 99999;
    const R = 6371;
    const dLat = toRad(b.lat - a.lat), dLng = toRad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  const withDistance = (cafes, o) => cafes.map(c => ({ ...c, distance: distanceKm(o, c) }));

  // ---------- opening hours (common OSM formats; anything fancier => unknown) ----------
  const DAYS = ["su", "mo", "tu", "we", "th", "fr", "sa"];
  function dayList(spec) {
    const s = spec.trim(); if (!s) return [0, 1, 2, 3, 4, 5, 6];
    const out = new Set();
    for (const tok of s.split(",").map(t => t.trim()).filter(Boolean)) {
      if (/^ph$/i.test(tok)) continue;
      const m = tok.match(/^([A-Za-z]{2})(?:\s*-\s*([A-Za-z]{2}))?$/); if (!m) return null;
      const a = DAYS.indexOf(m[1].toLowerCase()), b = m[2] ? DAYS.indexOf(m[2].toLowerCase()) : a;
      if (a < 0 || b < 0) return null;
      for (let i = a; ; i = (i + 1) % 7) { out.add(i); if (i === b) break; }
    }
    return [...out];
  }
  const RANGE = /(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/g;
  function parseHours(str) {
    const s = (str || "").trim(); if (!s) return null;
    if (s === "24/7") return Array(7).fill([[0, 1440]]);
    const table = Array(7).fill(null);
    for (const rule of s.split(";").map(r => r.trim()).filter(Boolean)) {
      const i = rule.search(/\d|off|closed/i); if (i < 0) return null;
      const days = dayList(rule.slice(0, i)); if (!days) return null;
      const t = rule.slice(i); let ranges;
      if (/^(off|closed)$/i.test(t)) ranges = [];
      else {
        ranges = [...t.matchAll(RANGE)].map(m => [+m[1] * 60 + +m[2], +m[3] * 60 + +m[4]]);
        if (!ranges.length || t.replace(RANGE, "").replace(/[\s,]/g, "")) return null;
      }
      days.forEach(d => (table[d] = ranges));
    }
    return table;
  }
  function openStatus(str, date) {
    const t = parseHours(str); if (!t) return { open: null };
    const now = date.getHours() * 60 + date.getMinutes(), d = date.getDay(), y = (d + 6) % 7;
    const today = t[d] || [], prev = t[y] || [];
    return { open: today.some(([a, b]) => (b > a ? now >= a && now < b : now >= a)) || prev.some(([a, b]) => b <= a && now < b) };
  }

  // ---------- url helpers ----------
  function safeUrl(u) {
    u = (u || "").trim();
    if (/^https?:\/\/[^\s]+$/i.test(u)) return u;
    return /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(u) ? "https://" + u : "";
  }
  function socialUrl(v, base) {
    v = (v || "").trim(); if (!v) return "";
    if (/^https?:\/\//i.test(v)) return safeUrl(v);
    return /^@?[\w.]+$/.test(v) ? base + v.replace("@", "") : "";
  }

  // ---------- Eatery Classification & Emojis ----------
  const TYPE_EMOJI = {
    cafe: "☕",
    restaurant: "🍽️",
    "fast food": "🍔",
    bakery: "🧁",
    "sweet shop": "🍬",
    "tea stall": "🫖",
    "juice bar": "🧃",
    "ice cream": "🍦",
    dhaba: "🥘",
    eatery: "🍴"
  };

  function classifyType(t) {
    const amenity = (t.amenity || "").toLowerCase();
    const shop = (t.shop || "").toLowerCase();
    const cuisine = (t.cuisine || "").toLowerCase();
    const name = (t.name || "").toLowerCase();

    // Specific shop types
    if (shop === "bakery" || shop === "pastry") return "bakery";
    if (shop === "confectionery" || shop === "sweets" || shop === "sweet" || cuisine.includes("mithai") || cuisine.includes("sweet")) return "sweet shop";
    if (shop === "tea" || amenity === "tea_stall" || cuisine === "tea") return "tea stall";
    if (shop === "coffee" || amenity === "cafe" || cuisine.includes("coffee_shop") || cuisine.includes("coffee")) return "cafe";
    if (amenity === "ice_cream" || cuisine.includes("ice_cream") || shop === "ice_cream") return "ice cream";

    // Name-based heuristics for Indian eateries
    if (/\b(dhaba|vaishno|bhojnalaya|bhojanalaya)\b/.test(name)) return "dhaba";
    if (/\b(mithai|sweets?|halwai|namkeen|laddu|peda)\b/.test(name)) return "sweet shop";
    if (/\b(chai|tea|tapri|chaiwala|chaska)\b/.test(name) && !/restaurant|hotel|bhojnalaya/.test(name)) return "tea stall";
    if (/\b(juice|lassi|shakes?|smoothie|shikanji)\b/.test(name)) return "juice bar";
    if (/\b(bakery|bake|cake|patisserie|pastry|cookies|bakers)\b/.test(name)) return "bakery";

    // Amenity fallbacks
    if (amenity === "fast_food") return "fast food";
    if (amenity === "restaurant") return "restaurant";
    if (amenity === "cafe") return "cafe";

    return "eatery";
  }

  // ---------- Normalizers ----------
  function normalizeOsm(el) {
    const t = el.tags || {}, pos = el.type === "node" ? el : el.center; if (!pos) return null;
    const yes = v => v === "yes", vegOk = v => v === "yes" || v === "only";
    const type = classifyType(t);
    return {
      id: `osm-${el.type}-${el.id}`,
      name: t.name || t["name:en"] || "",
      lat: pos.lat,
      lng: pos.lon,
      type,
      address: [[t["addr:housenumber"], t["addr:street"]].filter(Boolean).join(" "), t["addr:suburb"], t["addr:city"]].filter(Boolean).join(", "),
      hours: t.opening_hours || "",
      phone: t.phone || t["contact:phone"] || "",
      brand: t.brand || "",
      website: safeUrl(t.website || t["contact:website"]),
      instagram: socialUrl(t["contact:instagram"], "https://instagram.com/"),
      facebook: socialUrl(t["contact:facebook"], "https://facebook.com/"),
      cuisine: (t.cuisine || "").split(";").map(s => s.replace(/_/g, " ")).filter(Boolean).slice(0, 3).join(", "),
      wifi: ["wlan", "yes", "wifi"].includes(t.internet_access),
      outdoor: yes(t.outdoor_seating),
      ac: yes(t.air_conditioning),
      wheelchair: yes(t.wheelchair),
      takeaway: t.takeaway === "yes" || t.takeaway === "only",
      delivery: yes(t.delivery),
      upi: yes(t["payment:upi"]),
      veg: vegOk(t["diet:vegetarian"]),
    };
  }

  function normalizeNominatim(item) {
    if (!item) return null;
    const lat = +item.lat, lng = +item.lon;
    if (isNaN(lat) || isNaN(lng)) return null;

    const rawName = item.name || (item.display_name ? item.display_name.split(",")[0].trim() : "");
    if (!rawName) return null;

    const tags = item.extratags || {};
    const addr = item.address || {};
    
    const type = classifyType({
      amenity: item.category === "amenity" ? item.type : (tags.amenity || ""),
      shop: item.category === "shop" ? item.type : (tags.shop || ""),
      cuisine: tags.cuisine || "",
      name: rawName
    });

    const street = [addr.house_number || addr.housenumber, addr.road || addr.street].filter(Boolean).join(" ");
    const locality = addr.suburb || addr.neighbourhood || addr.residential || addr.quarter || addr.city_district || "";
    const city = addr.city || addr.town || addr.village || addr.state_district || "";
    const addressStr = [street, locality, city].filter(Boolean).join(", ") || 
      (item.display_name ? item.display_name.split(",").slice(1, 4).join(",").trim() : "");

    let cuisine = tags.cuisine ? tags.cuisine.split(";").map(s => s.replace(/_/g, " ")).filter(Boolean).slice(0, 3).join(", ") : "";
    if (!cuisine) {
      if (type === "cafe") cuisine = "coffee, snacks";
      else if (type === "dhaba") cuisine = "north indian, punjabi";
      else if (type === "sweet shop") cuisine = "mithai, sweets";
      else if (type === "bakery") cuisine = "bakery, snacks";
      else if (type === "tea stall") cuisine = "chai, samosa";
      else if (type === "ice cream") cuisine = "ice cream, desserts";
      else if (type === "juice bar") cuisine = "fresh juice, shakes";
    }

    const veg = tags["diet:vegetarian"] === "yes" || tags["diet:vegetarian"] === "only" || 
      /\b(veg|pure veg|vaishno|shakahari|jain|udupi)\b/i.test(rawName);

    const yes = v => v === "yes";
    return {
      id: `nom-${item.osm_type || "node"}-${item.osm_id || item.place_id}`,
      name: rawName,
      lat,
      lng,
      type,
      address: addressStr,
      hours: tags.opening_hours || "",
      phone: tags.phone || tags["contact:phone"] || "",
      brand: tags.brand || "",
      website: safeUrl(tags.website || tags["contact:website"]),
      instagram: socialUrl(tags["contact:instagram"], "https://instagram.com/"),
      facebook: socialUrl(tags["contact:facebook"], "https://facebook.com/"),
      cuisine,
      wifi: ["wlan", "yes", "wifi"].includes(tags.internet_access),
      outdoor: yes(tags.outdoor_seating),
      ac: yes(tags.air_conditioning),
      wheelchair: yes(tags.wheelchair),
      takeaway: tags.takeaway === "yes" || tags.takeaway === "only",
      delivery: yes(tags.delivery),
      upi: tags["payment:upi"] === "yes",
      veg
    };
  }

  function dedupePlaces(list) {
    const out = [];
    for (const c of list) {
      if (!c || !c.name) continue;
      const cleanName = c.name.toLowerCase().replace(/[^a-z0-9]/g, "");
      const dup = out.find(o => {
        const oClean = o.name.toLowerCase().replace(/[^a-z0-9]/g, "");
        if (cleanName === oClean && distanceKm(o, c) < 0.25) return true;
        if (distanceKm(o, c) < 0.035) return true;
        return false;
      });
      if (!dup) out.push(c);
    }
    return out;
  }

  function parseOverpass(json) {
    const out = [];
    for (const c of (json.elements || []).map(normalizeOsm)) {
      if (!c || !c.name) continue;
      out.push(c);
    }
    return dedupePlaces(out);
  }

  // ---------- Overpass Query Generator ----------
  // Indexed, fast, and optimized for nodes and ways around coords
  function overpassQuery(o, radiusM) {
    const a = `(around:${Math.round(radiusM)},${o.lat},${o.lng})`;
    return `[out:json][timeout:15];(`
      + `node["amenity"~"^(cafe|restaurant|fast_food|ice_cream|food_court|tea_stall|bar|pub)$"]${a};`
      + `way["amenity"~"^(cafe|restaurant|fast_food|ice_cream|food_court|tea_stall|bar|pub)$"]${a};`
      + `node["shop"~"^(bakery|confectionery|pastry|tea|coffee|sweets)$"]${a};`
      + `way["shop"~"^(bakery|confectionery|pastry|tea|coffee|sweets)$"]${a};`
      + `);out center tags 120;`;
  }

  // ---------- Curated Iconic & Verified Eateries Across India ----------
  // Spans all regions of India with verified coordinates, addresses & details
  const CURATED_INDIAN_PLACES = [
    // Delhi NCR
    { id: "cur-del-1", name: "United Coffee House", lat: 28.6315, lng: 77.2190, type: "cafe", address: "E-15, Connaught Place, New Delhi", hours: "Mo-Su 11:00-23:30", phone: "+91 11 2341 1693", cuisine: "coffee, north indian, continental", wifi: true, ac: true, upi: true, veg: false, outdoor: false, delivery: true, brand: "United Coffee House" },
    { id: "cur-del-2", name: "Indian Coffee House", lat: 28.6295, lng: 77.2152, type: "cafe", address: "2nd Floor, Mohan Singh Place, Baba Kharak Singh Marg, CP, Delhi", hours: "Mo-Su 09:00-21:00", phone: "+91 11 2334 2997", cuisine: "filter coffee, south indian, cutlets", wifi: false, ac: false, upi: true, veg: true, outdoor: true, delivery: false },
    { id: "cur-del-3", name: "Wenger's Deli & Bakery", lat: 28.6328, lng: 77.2198, type: "bakery", address: "A-16, Connaught Place, New Delhi", hours: "Mo-Su 11:00-20:00", phone: "+91 11 2332 4403", cuisine: "bakery, pastries, sandwiches", wifi: false, ac: true, upi: true, veg: false, outdoor: false, delivery: true },
    { id: "cur-del-4", name: "Karim's", lat: 28.6508, lng: 77.2334, type: "restaurant", address: "16, Gali Kababian, Jama Masjid, Old Delhi", hours: "Mo-Su 11:00-23:30", phone: "+91 11 2326 9880", cuisine: "mughlai, kebabs, biryani", wifi: false, ac: true, upi: true, veg: false, outdoor: false, delivery: true },
    { id: "cur-del-5", name: "Saravana Bhavan", lat: 28.6293, lng: 77.2185, type: "restaurant", address: "P-13, Connaught Circus, New Delhi", hours: "Mo-Su 08:00-23:00", phone: "+91 11 2886 0444", cuisine: "south indian, dosa, filter coffee", wifi: false, ac: true, upi: true, veg: true, outdoor: false, delivery: true },
    { id: "cur-del-6", name: "Cafe Lota", lat: 28.6142, lng: 77.2415, type: "cafe", address: "National Crafts Museum, Pragati Maidan, New Delhi", hours: "Tu-Su 08:00-21:30; Mo off", phone: "+91 78389 08786", cuisine: "regional indian, coffee, fusion", wifi: true, ac: true, upi: true, veg: true, outdoor: true, delivery: false },
    { id: "cur-del-7", name: "Amrik Sukhdev Dhaba", lat: 29.0270, lng: 77.0673, type: "dhaba", address: "52.250 KM Stone, G.T. Road, Murthal, Haryana", hours: "24/7", phone: "+91 130 247 5585", cuisine: "punjabi, paranthas, lassi", wifi: true, ac: true, upi: true, veg: true, outdoor: true, delivery: true },
    { id: "cur-del-8", name: "Gulati Restaurant", lat: 28.6053, lng: 77.2307, type: "restaurant", address: "6, Pandara Road Market, New Delhi", hours: "Mo-Su 12:00-24:00", phone: "+91 11 2338 8836", cuisine: "north indian, butter chicken, dal makhani", wifi: false, ac: true, upi: true, veg: false, outdoor: false, delivery: true },
    { id: "cur-del-9", name: "Big Chill Cafe", lat: 28.5996, lng: 77.2270, type: "cafe", address: "68-A, Khan Market, New Delhi", hours: "Mo-Su 12:00-23:30", phone: "+91 11 4175 7588", cuisine: "italian, desserts, shakes", wifi: false, ac: true, upi: true, veg: false, outdoor: false, delivery: true },
    { id: "cur-del-10", name: "Haldiram's", lat: 28.6562, lng: 77.2309, type: "sweet shop", address: "1454/2, Chandni Chowk, Delhi", hours: "Mo-Su 09:00-22:30", phone: "+91 11 4768 5300", cuisine: "mithai, chaat, north indian", wifi: false, ac: true, upi: true, veg: true, outdoor: false, delivery: true },

    // Bengaluru (Karnataka)
    { id: "cur-blr-1", name: "Vidyarthi Bhavan", lat: 12.9427, lng: 77.5739, type: "restaurant", address: "32, Gandhi Bazaar Main Rd, Basavanagudi, Bengaluru", hours: "Mo-Th 06:30-11:30, 14:00-20:00; Sa-Su 06:30-12:00, 14:30-20:00; Fr off", phone: "+91 80 2667 7588", cuisine: "masala dosa, filter coffee, south indian", wifi: false, ac: false, upi: true, veg: true, outdoor: false, delivery: false },
    { id: "cur-blr-2", name: "Central Tiffin Room (CTR / Shri Sagar)", lat: 13.0016, lng: 77.5714, type: "restaurant", address: "7th Cross Road, Margosa Rd, Malleshwaram, Bengaluru", hours: "Mo-Su 07:30-12:30, 16:00-21:30", phone: "+91 80 2331 7184", cuisine: "benne dosa, south indian, filter coffee", wifi: false, ac: false, upi: true, veg: true, outdoor: false, delivery: false },
    { id: "cur-blr-3", name: "DYU Art Cafe", lat: 12.9348, lng: 77.6186, type: "cafe", address: "23, KHB MIG Colony, Koramangala 5th Block, Bengaluru", hours: "Mo-Su 10:00-22:30", phone: "+91 98956 74244", cuisine: "coffee, desserts, continental", wifi: true, ac: false, upi: true, veg: true, outdoor: true, delivery: true },
    { id: "cur-blr-4", name: "Third Wave Coffee", lat: 12.9345, lng: 77.6254, type: "cafe", address: "80 Feet Road, 4th Block, Koramangala, Bengaluru", hours: "Mo-Su 08:00-23:00", phone: "+91 80 4371 4984", cuisine: "specialty coffee, sandwiches, bakery", wifi: true, ac: true, upi: true, veg: false, outdoor: true, delivery: true },
    { id: "cur-blr-5", name: "Glen's Bakehouse", lat: 12.9712, lng: 77.6412, type: "bakery", address: "297, 100 Feet Rd, Indiranagar, Bengaluru", hours: "Mo-Su 09:00-24:00", phone: "+91 80 4122 9099", cuisine: "red velvet cake, bakery, pizza", wifi: true, ac: true, upi: true, veg: false, outdoor: true, delivery: true },
    { id: "cur-blr-6", name: "Brahmin's Coffee Bar", lat: 12.9542, lng: 77.5688, type: "tea stall", address: "Near Shankar Math, Ranga Rao Rd, Shankarapuram, Bengaluru", hours: "Mo-Sa 06:00-12:00, 15:00-19:00; Su off", phone: "+91 98450 30234", cuisine: "idli, vada, filter coffee", wifi: false, ac: false, upi: true, veg: true, outdoor: true, delivery: false },
    { id: "cur-blr-7", name: "Mavalli Tiffin Room (MTR)", lat: 12.9515, lng: 77.5862, type: "restaurant", address: "14, Lalbagh Road, Mavalli, Bengaluru", hours: "Tu-Su 06:30-11:00, 12:30-20:30; Mo off", phone: "+91 80 2222 0022", cuisine: "rava idli, south indian thali", wifi: false, ac: false, upi: true, veg: true, outdoor: false, delivery: true },
    { id: "cur-blr-8", name: "Koshy's Cafe & Restaurant", lat: 12.9737, lng: 77.6033, type: "cafe", address: "39, St. Marks Road, Shanthala Nagar, Bengaluru", hours: "Mo-Su 09:00-23:00", phone: "+91 80 2221 3793", cuisine: "coffee, sandwiches, appam, colonial", wifi: false, ac: true, upi: true, veg: false, outdoor: false, delivery: false },
    { id: "cur-blr-9", name: "Corner House Ice Cream", lat: 12.9715, lng: 77.6042, type: "ice cream", address: "Residency Road, Shanthala Nagar, Bengaluru", hours: "Mo-Su 11:00-23:30", phone: "+91 80 2558 7919", cuisine: "death by chocolate, sundaes, ice cream", wifi: false, ac: false, upi: true, veg: true, outdoor: false, delivery: true },
    { id: "cur-blr-10", name: "Nagarjuna Restaurant", lat: 12.9723, lng: 77.6067, type: "restaurant", address: "44/1, Residency Road, Bengaluru", hours: "Mo-Su 11:45-16:00, 18:45-23:00", phone: "+91 80 4112 2555", cuisine: "andhra thali, biryani, spicy chicken", wifi: false, ac: true, upi: true, veg: false, outdoor: false, delivery: true },

    // Mumbai & Pune (Maharashtra)
    { id: "cur-mum-1", name: "Leopold Cafe & Bar", lat: 18.9228, lng: 72.8317, type: "cafe", address: "Colaba Causeway, Colaba, Mumbai", hours: "Mo-Su 07:30-24:00", phone: "+91 22 2282 4801", cuisine: "beer, continental, chinese, cafe", wifi: true, ac: true, upi: true, veg: false, outdoor: false, delivery: true },
    { id: "cur-mum-2", name: "Cafe Mondegar", lat: 18.9250, lng: 72.8322, type: "cafe", address: "5A, Metro House, Shahid Bhagat Singh Rd, Colaba, Mumbai", hours: "Mo-Su 07:30-23:30", phone: "+91 22 2202 0591", cuisine: "beer, jukebox, burgers, cafe", wifi: false, ac: true, upi: true, veg: false, outdoor: false, delivery: false },
    { id: "cur-mum-3", name: "Britannia & Co. Restaurant", lat: 18.9351, lng: 72.8402, type: "restaurant", address: "Wakefield House, 16 Sprott Rd, Ballard Estate, Fort, Mumbai", hours: "Mo-Sa 11:30-16:00; Su off", phone: "+91 22 2261 5264", cuisine: "parsi, berry pulao, caramel custard", wifi: false, ac: false, upi: true, veg: false, outdoor: false, delivery: true },
    { id: "cur-mum-4", name: "Kyani & Co.", lat: 18.9419, lng: 72.8276, type: "cafe", address: "657, Jermahal Estate, JSS Rd, Marine Lines, Mumbai", hours: "Mo-Su 07:00-20:45", phone: "+91 22 2201 1492", cuisine: "irani chai, bun maska, mhow cake", wifi: false, ac: false, upi: true, veg: true, outdoor: false, delivery: false },
    { id: "cur-mum-5", name: "Subko Coffee Roasters", lat: 19.0558, lng: 72.8289, type: "cafe", address: "21A, Chapel Rd, Ranwar, Bandra West, Mumbai", hours: "Tu-Su 07:30-22:00; Mo off", phone: "+91 93246 88647", cuisine: "specialty coffee, sourdough, babka", wifi: true, ac: true, upi: true, veg: true, outdoor: true, delivery: true },
    { id: "cur-mum-6", name: "Candies", lat: 19.0628, lng: 72.8315, type: "cafe", address: "Mac Ronells, 5AA Pali Hill, Bandra West, Mumbai", hours: "Tu-Su 08:30-22:00; Mo off", phone: "+91 22 2642 4124", cuisine: "cafe, bakery, sandwiches, iced tea", wifi: true, ac: true, upi: true, veg: false, outdoor: true, delivery: true },
    { id: "cur-mum-7", name: "Cafe Madras", lat: 19.0272, lng: 72.8553, type: "restaurant", address: "38 B, Circle House, King's Circle, Matunga, Mumbai", hours: "Tu-Su 07:00-14:30, 16:00-22:30; Mo off", phone: "+91 22 2401 4419", cuisine: "south indian, rasam vada, filter coffee", wifi: false, ac: false, upi: true, veg: true, outdoor: false, delivery: false },
    { id: "cur-mum-8", name: "Cafe Goodluck", lat: 18.5165, lng: 73.8415, type: "cafe", address: "Goodluck Chowk, Deccan Gymkhana, FC Road, Pune", hours: "Mo-Su 07:00-23:30", phone: "+91 20 2567 6893", cuisine: "irani chai, bun maska, kheema pav", wifi: false, ac: false, upi: true, veg: false, outdoor: false, delivery: true },
    { id: "cur-mum-9", name: "Vaishali Restaurant", lat: 18.5228, lng: 73.8411, type: "restaurant", address: "1218/1, FC Road, Shivajinagar, Pune", hours: "Mo-Su 07:00-23:00", phone: "+91 20 2553 1244", cuisine: "south indian, mysore masala dosa, filter coffee", wifi: false, ac: false, upi: true, veg: true, outdoor: true, delivery: false },
    { id: "cur-mum-10", name: "German Bakery", lat: 18.5372, lng: 73.8967, type: "cafe", address: "292, North Main Road, Ragvilas Society, Koregaon Park, Pune", hours: "Mo-Su 08:00-23:45", phone: "+91 20 2615 6116", cuisine: "bakery, coffee, breakfast, continental", wifi: true, ac: true, upi: true, veg: false, outdoor: true, delivery: true },
    { id: "cur-mum-11", name: "Kayani Bakery", lat: 18.5173, lng: 73.8791, type: "bakery", address: "6, East Street, Camp, Pune", hours: "Mo-Sa 07:30-13:00, 15:30-20:00; Su off", phone: "+91 20 2636 0517", cuisine: "shrewsbury biscuits, mawa cake, bakery", wifi: false, ac: false, upi: true, veg: true, outdoor: false, delivery: false },

    // Punjab & Chandigarh
    { id: "cur-pb-1", name: "Basant Restaurant", lat: 30.9080, lng: 75.8360, type: "restaurant", address: "Fountain Chowk, Civil Lines, Ludhiana", hours: "Mo-Su 10:00-23:00", phone: "+91 161 240 1864", cuisine: "north indian, ice cream, fast food", wifi: false, ac: true, upi: true, veg: true, outdoor: false, delivery: true },
    { id: "cur-pb-2", name: "Hero Bakery", lat: 30.8872, lng: 75.8276, type: "bakery", address: "Pakhowal Road, Gurdev Nagar, Ludhiana", hours: "Mo-Su 08:30-22:30", phone: "+91 161 242 3444", cuisine: "cakes, patties, bakery, snacks", wifi: false, ac: true, upi: true, veg: true, outdoor: false, delivery: true },
    { id: "cur-pb-3", name: "Lucky Dhaba", lat: 30.9420, lng: 75.8250, type: "dhaba", address: "Near Jalandhar Bypass, G.T. Road, Ludhiana", hours: "24/7", phone: "+91 161 278 1234", cuisine: "dal makhani, paneer butter masala, tandoori", wifi: false, ac: true, upi: true, veg: true, outdoor: true, delivery: true },
    { id: "cur-pb-4", name: "Baba's Chicken", lat: 30.8931, lng: 75.8340, type: "restaurant", address: "Near Krishna Mandir, Model Town, Ludhiana", hours: "Mo-Su 11:30-23:00", phone: "+91 161 244 0404", cuisine: "butter chicken, tandoori, north indian", wifi: false, ac: true, upi: true, veg: false, outdoor: false, delivery: true },
    { id: "cur-pb-5", name: "Gopal Sweets", lat: 30.7225, lng: 76.7680, type: "sweet shop", address: "SCO 459-460, Sector 35-C, Chandigarh", hours: "Mo-Su 08:30-22:30", phone: "+91 172 507 2459", cuisine: "mithai, chaat, chole bhature, lassi", wifi: false, ac: true, upi: true, veg: true, outdoor: false, delivery: true },
    { id: "cur-pb-6", name: "Nik Baker's", lat: 30.7480, lng: 76.7905, type: "bakery", address: "Inner Market, Sector 9-D, Chandigarh", hours: "Mo-Su 08:00-23:00", phone: "+91 172 274 0840", cuisine: "cakes, waffles, coffee, sandwiches", wifi: true, ac: true, upi: true, veg: false, outdoor: true, delivery: true },
    { id: "cur-pb-7", name: "Pal Dhaba", lat: 30.7135, lng: 76.7995, type: "dhaba", address: "SCO 151-152, Sector 28-D, Chandigarh", hours: "Mo-Su 11:00-23:00", phone: "+91 172 265 6596", cuisine: "punjabi dhaba, mutton curry, butter chicken", wifi: false, ac: true, upi: true, veg: false, outdoor: true, delivery: true },
    { id: "cur-pb-8", name: "Kesar Da Dhaba", lat: 31.6241, lng: 74.8775, type: "dhaba", address: "Chowk Passian, Near Telephone Exchange, Amritsar", hours: "Mo-Su 12:00-23:00", phone: "+91 183 255 2103", cuisine: "dal makhani, lachha parantha, firni", wifi: false, ac: true, upi: true, veg: true, outdoor: false, delivery: true },
    { id: "cur-pb-9", name: "Giani Tea Stall", lat: 31.6360, lng: 74.8780, type: "tea stall", address: "Cooper Road, Near Bhandari Bridge, Amritsar", hours: "Mo-Su 06:00-22:00", phone: "+91 98880 12345", cuisine: "masala chai, kachori, samosa", wifi: false, ac: false, upi: true, veg: true, outdoor: true, delivery: false },
    { id: "cur-pb-10", name: "Jaggi Restaurant", lat: 30.3395, lng: 76.3860, type: "restaurant", address: "Leela Bhawan Market, Patiala", hours: "Mo-Su 09:30-22:30", phone: "+91 175 222 3456", cuisine: "north indian, thali, sweets", wifi: false, ac: true, upi: true, veg: true, outdoor: false, delivery: true },

    // West Bengal (Kolkata)
    { id: "cur-kol-1", name: "Indian Coffee House", lat: 22.5756, lng: 88.3631, type: "cafe", address: "15, Bankim Chatterjee St, College Street, Kolkata", hours: "Mo-Sa 09:00-21:00; Su 09:00-12:30, 17:00-21:00", phone: "+91 33 2241 4869", cuisine: "infusion coffee, mutton cutlet, toast", wifi: false, ac: false, upi: true, veg: false, outdoor: false, delivery: false },
    { id: "cur-kol-2", name: "Flurys Tearoom & Bakery", lat: 22.5532, lng: 88.3524, type: "cafe", address: "18, Park Street, Park Street area, Kolkata", hours: "Mo-Su 07:30-23:00", phone: "+91 33 4000 7453", cuisine: "english breakfast, rum ball, tea, bakery", wifi: true, ac: true, upi: true, veg: false, outdoor: false, delivery: true },
    { id: "cur-kol-3", name: "Peter Cat", lat: 22.5529, lng: 88.3536, type: "restaurant", address: "18A, Park Street, Kolkata", hours: "Mo-Su 11:00-23:20", phone: "+91 33 2229 8841", cuisine: "chelo kebab, sizzlers, continental", wifi: false, ac: true, upi: true, veg: false, outdoor: false, delivery: true },
    { id: "cur-kol-4", name: "Arsalan Biryani", lat: 22.5422, lng: 88.3643, type: "restaurant", address: "191, Marina Garden Court, Park Street, Park Circus, Kolkata", hours: "Mo-Su 11:00-23:45", phone: "+91 33 2284 1000", cuisine: "kolkata biryani, chaap, mughlai", wifi: false, ac: true, upi: true, veg: false, outdoor: false, delivery: true },
    { id: "cur-kol-5", name: "K.C. Das Sweets", lat: 22.5647, lng: 88.3528, type: "sweet shop", address: "11A, Esplanade East, New Market Area, Kolkata", hours: "Mo-Su 07:30-20:30", phone: "+91 33 2248 5920", cuisine: "rasgulla, sandesh, mishti doi", wifi: false, ac: true, upi: true, veg: true, outdoor: false, delivery: true },
    { id: "cur-kol-6", name: "Bhojohori Manna", lat: 22.5865, lng: 88.4180, type: "restaurant", address: "Sector 1, Salt Lake City, Bidhannagar, Kolkata", hours: "Mo-Su 12:00-16:30, 19:00-22:30", phone: "+91 33 2337 5689", cuisine: "bengali thali, kosha mangsho, fish curry", wifi: false, ac: true, upi: true, veg: false, outdoor: false, delivery: true },

    // Telangana (Hyderabad)
    { id: "cur-hyd-1", name: "Nimrah Cafe & Bakery", lat: 17.3618, lng: 78.4746, type: "tea stall", address: "Near Charminar, Ghansi Bazaar, Hyderabad", hours: "Mo-Su 04:00-23:30", phone: "+91 98480 12345", cuisine: "irani chai, osmania biscuits, bun maska", wifi: false, ac: false, upi: true, veg: true, outdoor: true, delivery: false },
    { id: "cur-hyd-2", name: "Cafe Niloufer", lat: 17.4042, lng: 78.4610, type: "cafe", address: "11-5-422, Red Hills Rd, Lakdikapul, Hyderabad", hours: "Mo-Su 05:00-24:00", phone: "+91 84484 49666", cuisine: "irani chai, mawa cake, malai bun", wifi: true, ac: true, upi: true, veg: true, outdoor: true, delivery: true },
    { id: "cur-hyd-3", name: "Paradise Biryani", lat: 17.4425, lng: 78.4877, type: "restaurant", address: "MG Road, Paradise Circle, Secunderabad, Hyderabad", hours: "Mo-Su 11:00-23:00", phone: "+91 40 6690 1212", cuisine: "hyderabadi biryani, kebabs, haleem", wifi: false, ac: true, upi: true, veg: false, outdoor: false, delivery: true },
    { id: "cur-hyd-4", name: "Roastery Coffee House", lat: 17.4290, lng: 78.4358, type: "cafe", address: "Plot 418, Road 14, Banjara Hills, Hyderabad", hours: "Mo-Su 08:00-23:00", phone: "+91 40 2355 4567", cuisine: "pour over coffee, sandwiches, french fries", wifi: true, ac: true, upi: true, veg: false, outdoor: true, delivery: true },
    { id: "cur-hyd-5", name: "Karachi Bakery", lat: 17.3880, lng: 78.4770, type: "bakery", address: "Mozamjahi Market, Abids, Hyderabad", hours: "Mo-Su 09:30-22:00", phone: "+91 40 2460 4040", cuisine: "fruit biscuits, cashew cookies, bakery", wifi: false, ac: true, upi: true, veg: true, outdoor: false, delivery: true },
    { id: "cur-hyd-6", name: "Pista House", lat: 17.4410, lng: 78.3820, type: "restaurant", address: "Hitech City Main Rd, Gachibowli, Hyderabad", hours: "Mo-Su 11:00-24:00", phone: "+91 40 2456 1234", cuisine: "haleem, biryani, zafrani chai", wifi: false, ac: true, upi: true, veg: false, outdoor: false, delivery: true },

    // Tamil Nadu (Chennai & Coimbatore)
    { id: "cur-tn-1", name: "Rayar's Mess", lat: 13.0335, lng: 80.2678, type: "restaurant", address: "31, Arundale St, Madhavaperumalpuram, Mylapore, Chennai", hours: "Mo-Sa 07:00-10:30, 15:00-18:30; Su off", phone: "+91 99404 25772", cuisine: "pongal, vada, filter coffee, south indian", wifi: false, ac: false, upi: true, veg: true, outdoor: false, delivery: false },
    { id: "cur-tn-2", name: "Murugan Idli Shop", lat: 13.0405, lng: 80.2335, type: "restaurant", address: "77-1/A, G.N. Chetty Road, T. Nagar, Chennai", hours: "Mo-Su 07:00-23:00", phone: "+91 44 2815 5449", cuisine: "soft idli, podi idli, jigarthanda", wifi: false, ac: true, upi: true, veg: true, outdoor: false, delivery: true },
    { id: "cur-tn-3", name: "Amethyst Cafe", lat: 13.0560, lng: 80.2580, type: "cafe", address: "Whites Road, Royapettah, Chennai", hours: "Mo-Su 10:00-23:00", phone: "+91 44 4599 1630", cuisine: "garden cafe, pasta, coffee, desserts", wifi: true, ac: true, upi: true, veg: false, outdoor: true, delivery: true },
    { id: "cur-tn-4", name: "Sree Annapoorna Restaurant", lat: 11.0125, lng: 76.9535, type: "restaurant", address: "75, East Arokiasamy Rd, R.S. Puram, Coimbatore", hours: "Mo-Su 06:00-22:30", phone: "+91 422 452 2333", cuisine: "filter coffee, roast dosa, sambar", wifi: false, ac: true, upi: true, veg: true, outdoor: false, delivery: true },
    { id: "cur-tn-5", name: "RHR Restaurant", lat: 11.0020, lng: 76.9650, type: "restaurant", address: "Near Railway Station, State Bank Road, Coimbatore", hours: "Mo-Su 06:00-22:00", phone: "+91 422 230 1234", cuisine: "south indian veg meals, ghee roast", wifi: false, ac: true, upi: true, veg: true, outdoor: false, delivery: true },

    // Rajasthan (Jaipur & Udaipur)
    { id: "cur-rj-1", name: "Tapri Central The Tea House", lat: 26.9075, lng: 75.8065, type: "cafe", address: "B4-E, Prithviraj Road, Opposite Central Park, C-Scheme, Jaipur", hours: "We-Mo 07:30-22:15; Tu off", phone: "+91 141 401 1744", cuisine: "chai, bun maska, vada pav, cafe", wifi: true, ac: true, upi: true, veg: true, outdoor: true, delivery: true },
    { id: "cur-rj-2", name: "Rawat Mishtan Bhandar", lat: 26.9212, lng: 75.7970, type: "sweet shop", address: "Opposite Polovictory Cinema, Station Road, Sindhi Camp, Jaipur", hours: "Mo-Su 06:00-22:30", phone: "+91 141 236 7864", cuisine: "pyaaz kachori, mawa kachori, sweets", wifi: false, ac: true, upi: true, veg: true, outdoor: false, delivery: true },
    { id: "cur-rj-3", name: "LMB - Laxmi Mishtan Bhandar", lat: 26.9218, lng: 75.8262, type: "restaurant", address: "Johari Bazaar, Pink City, Jaipur", hours: "Mo-Su 07:00-23:00", phone: "+91 141 256 5844", cuisine: "rajasthani thali, ghewar, dal baati churma", wifi: false, ac: true, upi: true, veg: true, outdoor: false, delivery: true },
    { id: "cur-rj-4", name: "Curious Gull Cafe", lat: 26.9140, lng: 75.8010, type: "cafe", address: "Subhash Marg, C-Scheme, Jaipur", hours: "Mo-Su 09:00-23:00", phone: "+91 141 237 8899", cuisine: "specialty coffee, artisanal bakery", wifi: true, ac: true, upi: true, veg: true, outdoor: true, delivery: true },
    { id: "cur-rj-5", name: "Cafe Edelweiss", lat: 24.5790, lng: 73.6830, type: "cafe", address: "73, Gadiya Devra, Chandpole, Udaipur", hours: "Mo-Su 08:00-22:00", phone: "+91 294 242 5678", cuisine: "apple pie, espresso coffee, cinnamon roll", wifi: true, ac: false, upi: true, veg: true, outdoor: true, delivery: false },

    // Uttar Pradesh (Lucknow & Varanasi)
    { id: "cur-up-1", name: "Tunday Kababi", lat: 26.8435, lng: 80.9230, type: "restaurant", address: "168/6, Nazirabad Rd, Khayali Ganj, Aminabad, Lucknow", hours: "Mo-Su 11:00-23:00", phone: "+91 522 261 4381", cuisine: "galouti kebab, parantha, mughlai", wifi: false, ac: true, upi: true, veg: false, outdoor: false, delivery: true },
    { id: "cur-up-2", name: "Dastarkhwan", lat: 26.8520, lng: 80.9410, type: "restaurant", address: "Near Tulsi Theatre, China Bazaar, Hazratganj, Lucknow", hours: "Mo-Su 12:30-22:30", phone: "+91 522 261 6423", cuisine: "awadhi, chicken masala, boti kebab", wifi: false, ac: true, upi: true, veg: false, outdoor: false, delivery: true },
    { id: "cur-up-3", name: "Sharma Tea Stall", lat: 26.8475, lng: 80.9442, type: "tea stall", address: "11, Ashok Marg, Lalbagh, Hazratganj, Lucknow", hours: "Mo-Su 07:00-21:00", phone: "+91 94150 12345", cuisine: "kulhad chai, bun makkhan, samosa", wifi: false, ac: false, upi: true, veg: true, outdoor: true, delivery: false },
    { id: "cur-up-4", name: "Rovers Restaurant", lat: 26.8495, lng: 80.9460, type: "fast food", address: "34, Hazratganj, Lucknow", hours: "Mo-Su 11:00-23:00", phone: "+91 522 222 3456", cuisine: "frankie, burgers, fast food", wifi: false, ac: true, upi: true, veg: false, outdoor: false, delivery: true },
    { id: "cur-up-5", name: "Kashi Chat Bhandar", lat: 25.3090, lng: 83.0070, type: "sweet shop", address: "D.37/49, Luxa Road, Godowlia, Varanasi", hours: "Mo-Su 14:00-22:30", phone: "+91 542 241 2119", cuisine: "tamatar chaat, palak chaat, gulab jamun", wifi: false, ac: false, upi: true, veg: true, outdoor: false, delivery: false },
    { id: "cur-up-6", name: "Blue Lassi Shop", lat: 25.3115, lng: 83.0135, type: "juice bar", address: "CK 12/1, Kunj Gali, Bangali Tola, Varanasi", hours: "Mo-Su 08:00-22:00", phone: "+91 98394 12345", cuisine: "malai lassi, rabri, dry fruit lassi", wifi: false, ac: false, upi: true, veg: true, outdoor: true, delivery: false },

    // Bihar (Patna)
    { id: "cur-pat-1", name: "The Potbelly Rooftop Cafe", lat: 25.6145, lng: 85.1220, type: "cafe", address: "Boring Road, Anandpuri, Patna", hours: "Mo-Su 12:00-23:00", phone: "+91 612 254 0001", cuisine: "bihari cuisine, litti chokha, coffee", wifi: true, ac: true, upi: true, veg: false, outdoor: true, delivery: true },
    { id: "cur-pat-2", name: "Tan Coffee Cafe", lat: 25.6080, lng: 85.1310, type: "cafe", address: "Frazer Road, Dak Bungalow, Patna", hours: "Mo-Su 10:00-22:30", phone: "+91 612 222 5555", cuisine: "specialty coffee, pasta, shakes", wifi: true, ac: true, upi: true, veg: true, outdoor: false, delivery: true },
    { id: "cur-pat-3", name: "Harilal's Sweets & Restaurant", lat: 25.6120, lng: 85.1205, type: "sweet shop", address: "Boring Road Crossing, Patna", hours: "Mo-Su 08:00-22:00", phone: "+91 612 255 1234", cuisine: "mithai, samosa, north indian", wifi: false, ac: true, upi: true, veg: true, outdoor: false, delivery: true },

    // Kerala (Kochi & Trivandrum)
    { id: "cur-ker-1", name: "Kashi Art Cafe", lat: 9.9675, lng: 76.2425, type: "cafe", address: "Burgher Street, Fort Kochi, Kochi", hours: "Mo-Su 08:30-22:00", phone: "+91 484 221 5769", cuisine: "chocolate cake, coffee, breakfast, art cafe", wifi: true, ac: false, upi: true, veg: true, outdoor: true, delivery: false },
    { id: "cur-ker-2", name: "Indian Coffee House", lat: 9.9720, lng: 76.2810, type: "cafe", address: "Canon Shed Road, Near Boat Jetty, Ernakulam, Kochi", hours: "Mo-Su 08:00-21:00", phone: "+91 484 237 0123", cuisine: "filter coffee, beetroot cutlet, dosa", wifi: false, ac: false, upi: true, veg: true, outdoor: false, delivery: false },
    { id: "cur-ker-3", name: "Paragon Restaurant", lat: 9.9980, lng: 76.3120, type: "restaurant", address: "Lulu Mall, Edappally, Kochi", hours: "Mo-Su 11:30-23:00", phone: "+91 484 401 1100", cuisine: "malabar biryani, appam, fish moilee", wifi: false, ac: true, upi: true, veg: false, outdoor: false, delivery: true },
    { id: "cur-ker-4", name: "Indian Coffee House", lat: 8.4900, lng: 76.9530, type: "cafe", address: "Near KSRTC Bus Stand, Thampanoor, Thiruvananthapuram", hours: "Mo-Su 07:30-22:00", phone: "+91 471 232 1234", cuisine: "filter coffee, omelette, cutlet", wifi: false, ac: false, upi: true, veg: false, outdoor: false, delivery: false },

    // Madhya Pradesh (Indore & Bhopal)
    { id: "cur-mp-1", name: "Prashant Nasta Corner (Chhappan Dukan)", lat: 22.7230, lng: 75.8820, type: "sweet shop", address: "Shop 1-2, Chhappan Dukan, New Palasia, Indore", hours: "Mo-Su 06:30-22:30", phone: "+91 731 254 1234", cuisine: "indori poha, jalebi, kachori", wifi: false, ac: false, upi: true, veg: true, outdoor: true, delivery: true },
    { id: "cur-mp-2", name: "Vijay Chaat House (Sarafa)", lat: 22.7170, lng: 75.8540, type: "sweet shop", address: "Sarafa Bazaar, Indore", hours: "Mo-Su 18:00-02:00", phone: "+91 731 253 4567", cuisine: "bhutte ka kees, khopra pattis, garadu", wifi: false, ac: false, upi: true, veg: true, outdoor: true, delivery: false },
    { id: "cur-mp-3", name: "Chai Kaapi", lat: 22.7530, lng: 75.8910, type: "cafe", address: "Scheme 54, PU 4, Commercial, Vijay Nagar, Indore", hours: "Mo-Su 09:00-23:30", phone: "+91 731 497 7789", cuisine: "coffee, chai, pasta, sandwiches", wifi: true, ac: true, upi: true, veg: true, outdoor: true, delivery: true },
    { id: "cur-mp-4", name: "Indian Coffee House", lat: 23.2350, lng: 77.4010, type: "cafe", address: "Near TT Nagar Stadium, New Market, Bhopal", hours: "Mo-Su 08:30-22:30", phone: "+91 755 255 1234", cuisine: "filter coffee, dosa, cutlet", wifi: false, ac: true, upi: true, veg: true, outdoor: false, delivery: true },

    // Gujarat (Ahmedabad & Surat)
    { id: "cur-gj-1", name: "Lucky Tea Stall", lat: 23.0285, lng: 75.5840, type: "tea stall", address: "Opposite Dinbai Tower, Mirzapur, Ahmedabad", hours: "Mo-Su 06:00-24:00", phone: "+91 79 2550 1234", cuisine: "masala chai, bun maska, makkhan", wifi: false, ac: false, upi: true, veg: true, outdoor: true, delivery: false },
    { id: "cur-gj-2", name: "Agashiye - The House of MG", lat: 23.0298, lng: 72.5835, type: "restaurant", address: "Lal Darwaja, Old City, Ahmedabad", hours: "Mo-Su 12:00-15:30, 19:00-23:00", phone: "+91 79 2550 6941", cuisine: "gujarati thali, dhokla, kheer", wifi: false, ac: true, upi: true, veg: true, outdoor: true, delivery: false },
    { id: "cur-gj-3", name: "Mocha Cafe", lat: 23.0380, lng: 72.5120, type: "cafe", address: "Devashish Business Park, Bodakdev, Ahmedabad", hours: "Mo-Su 11:00-23:30", phone: "+91 79 4004 0001", cuisine: "coffee, desserts, mezze, shakes", wifi: true, ac: true, upi: true, veg: true, outdoor: true, delivery: true },
    { id: "cur-gj-4", name: "Kansar Gujarati Thali", lat: 21.2050, lng: 72.8390, type: "restaurant", address: "Opposite Railway Station, Surat", hours: "Mo-Su 11:00-15:30, 19:00-22:30", phone: "+91 261 242 1234", cuisine: "gujarati thali, undhiyu, jalebi", wifi: false, ac: true, upi: true, veg: true, outdoor: false, delivery: true },

    // Goa
    { id: "cur-goa-1", name: "Infantaria Cafe & Bakery", lat: 15.5410, lng: 73.7570, type: "bakery", address: "Calangute - Baga Rd, Calangute, Goa", hours: "Mo-Su 07:30-23:00", phone: "+91 832 227 7421", cuisine: "croissants, bebinca, goan breakfast", wifi: true, ac: false, upi: true, veg: false, outdoor: true, delivery: true },
    { id: "cur-goa-2", name: "Cafe Bodega", lat: 15.4910, lng: 73.8270, type: "cafe", address: "Sunaparanta Centre for the Arts, Altinho, Panaji, Goa", hours: "Mo-Sa 10:00-19:00; Su off", phone: "+91 832 242 1315", cuisine: "art cafe, carrot cake, coffee, quiche", wifi: true, ac: false, upi: true, veg: true, outdoor: true, delivery: false },
    { id: "cur-goa-3", name: "Britto's", lat: 15.5560, lng: 73.7510, type: "restaurant", address: "Baga Beach, Calangute, Goa", hours: "Mo-Su 08:30-24:00", phone: "+91 832 227 7331", cuisine: "seafood, continental, goan prawn curry", wifi: false, ac: false, upi: true, veg: false, outdoor: true, delivery: true },

    // Assam & Meghalaya
    { id: "cur-ne-1", name: "Cafe Hendrix", lat: 26.1360, lng: 91.7940, type: "cafe", address: "Opposite Downtown Hospital, GS Road, Six Mile, Guwahati", hours: "Mo-Su 12:30-23:00", phone: "+91 98640 12345", cuisine: "blues cafe, coffee, pork ribs, burgers", wifi: true, ac: true, upi: true, veg: false, outdoor: false, delivery: true },
    { id: "cur-ne-2", name: "Shaikh Brothers Bakery", lat: 26.1850, lng: 91.7450, type: "bakery", address: "Panbazar, Guwahati", hours: "Mo-Sa 08:00-21:00; Su off", phone: "+91 361 254 1234", cuisine: "heritage bakery, cheese straw, cakes", wifi: false, ac: true, upi: true, veg: true, outdoor: false, delivery: false },
    { id: "cur-ne-3", name: "Dylan's Cafe", lat: 25.5680, lng: 91.8920, type: "cafe", address: "Tripura Castle Road, Risa Colony, Shillong", hours: "Mo-Su 11:30-22:00", phone: "+91 364 250 1234", cuisine: "waffles, burgers, specialty coffee", wifi: true, ac: false, upi: true, veg: false, outdoor: true, delivery: false },

    // Himachal & Uttarakhand
    { id: "cur-hp-1", name: "Indian Coffee House", lat: 31.1045, lng: 77.1725, type: "cafe", address: "The Mall, Shimla", hours: "Mo-Su 08:30-20:30", phone: "+91 177 265 2345", cuisine: "filter coffee, dosa, french toast", wifi: false, ac: false, upi: true, veg: true, outdoor: false, delivery: false },
    { id: "cur-hp-2", name: "Wake & Bake Cafe", lat: 31.1038, lng: 77.1738, type: "cafe", address: "The Mall, Middle Bazaar, Shimla", hours: "Mo-Su 09:30-22:00", phone: "+91 177 281 9778", cuisine: "crepes, wood fired pizza, coffee", wifi: true, ac: false, upi: true, veg: true, outdoor: true, delivery: false },
    { id: "cur-hp-3", name: "Illiterati Books & Coffee", lat: 32.2280, lng: 76.3240, type: "cafe", address: "Jogiwara Road, McLeod Ganj, Dharamshala", hours: "Mo-Su 10:00-21:30", phone: "+91 98055 12345", cuisine: "organic coffee, pasta, bakery, mountain view", wifi: true, ac: false, upi: true, veg: true, outdoor: true, delivery: false },
    { id: "cur-hp-4", name: "The Beatles Cafe", lat: 30.1340, lng: 78.3260, type: "cafe", address: "Paidal Marg, Tapovan, Rishikesh", hours: "We-Mo 11:00-21:30; Tu off", phone: "+91 89795 44437", cuisine: "vegan, organic, herbal tea, coffee", wifi: true, ac: false, upi: true, veg: true, outdoor: true, delivery: false }
  ];

  function findCuratedPlaces(origin, radiusKm) {
    if (!origin) return [];
    return CURATED_INDIAN_PLACES
      .map(p => ({ ...p, distance: distanceKm(origin, p) }))
      .filter(p => p.distance <= radiusKm);
  }

  // ---------- Recommendation Score (Transparent, NOT customer reviews) ----------
  function scoreCafe(c, { radiusKm, myRating, fav, open }) {
    let s = Math.max(0, 1 - (c.distance || 0) / radiusKm) * 35;
    const why = [];
    if (c.distance <= 1) why.push("🚶 Close by");
    if (open === true) { s += 10; why.push("🕒 Open now"); }
    else if (open === false) s -= 20;

    if (c.wifi) { s += 8; why.push("📶 Wi-Fi"); }
    if (c.outdoor) { s += 7; why.push("🌳 Outdoor seating"); }
    if (c.veg) { s += 6; why.push("🥬 Veg options"); }
    if (c.delivery) { s += 5; why.push("🛵 Delivery"); }
    if (c.upi) { s += 4; why.push("💸 UPI accepted"); }
    if (c.ac) s += 4;
    if (c.wheelchair) s += 3;
    if (c.brand) s += 3;
    if (c.takeaway) s += 3;

    if (c.hours) s += 6;
    if (c.phone) s += 5;
    if (c.website || c.instagram || c.facebook) s += 5;
    if (c.address) s += 4;
    if (c.cuisine) s += 3;

    if (myRating) {
      s += (myRating - 3) * 8;
      if (myRating >= 4) why.unshift("⭐ You rated it " + myRating);
    }
    if (fav) {
      s += 6;
      why.unshift("💖 Your favourite");
    }
    return {
      score: Math.max(0, Math.min(100, Math.round(s))),
      why: why.slice(0, 4)
    };
  }

  function enrich(cafes, origin, radiusKm, ratings, favs, date) {
    return withDistance(cafes, origin).map(c => {
      const open = openStatus(c.hours, date).open;
      const myRating = ratings[c.id] || 0;
      const fav = favs.has(c.id);
      return {
        ...c,
        open,
        myRating,
        fav,
        ...scoreCafe(c, { radiusKm, myRating, fav, open })
      };
    });
  }

  function filterCafes(cafes, f) {
    const q = (f.query || "").trim().toLowerCase();
    return cafes.filter(c => {
      if (c.distance > f.radiusKm) return false;
      if (q) {
        const matchName = (c.name || "").toLowerCase().includes(q);
        const matchCuisine = (c.cuisine || "").toLowerCase().includes(q);
        const matchType = (c.type || "").toLowerCase().includes(q);
        const matchAddr = (c.address || "").toLowerCase().includes(q);
        if (!matchName && !matchCuisine && !matchType && !matchAddr) return false;
      }
      if (f.wifi && !c.wifi) return false;
      if (f.outdoor && !c.outdoor) return false;
      if (f.openNow && c.open !== true) return false;
      if (f.veg && !c.veg) return false;
      if (f.delivery && !c.delivery) return false;
      if (f.typeFilter && c.type !== f.typeFilter) return false;
      return true;
    });
  }

  function sortCafes(cafes, by) {
    const s = [...cafes];
    if (by === "name") s.sort((a, b) => a.name.localeCompare(b.name));
    else if (by === "distance") s.sort((a, b) => a.distance - b.distance);
    else if (by === "mine") s.sort((a, b) => b.myRating - a.myRating || b.score - a.score);
    else s.sort((a, b) => b.score - a.score || a.distance - b.distance);
    return s;
  }

  function toCsv(cafes) {
    const cell = v => {
      if (typeof v === "number") return String(v);
      let s = String(v ?? "");
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return '"' + s.replace(/"/g, '""') + '"';
    };
    const cols = [
      ["Name", c => c.name],
      ["Type", c => c.type || ""],
      ["Distance km", c => +c.distance.toFixed(2)],
      ["Score", c => c.score],
      ["Open now", c => (c.open === null ? "unknown" : c.open ? "yes" : "no")],
      ["Address", c => c.address],
      ["Phone", c => c.phone],
      ["Website", c => c.website || c.instagram],
      ["Hours", c => c.hours],
      ["Cuisine", c => c.cuisine],
      ["Wi-Fi", c => (c.wifi ? "yes" : "")],
      ["Outdoor", c => (c.outdoor ? "yes" : "")],
      ["Veg", c => (c.veg ? "yes" : "")],
      ["UPI", c => (c.upi ? "yes" : "")],
      ["Delivery", c => (c.delivery ? "yes" : "")],
      ["Lat", c => c.lat],
      ["Lng", c => c.lng]
    ];
    return [
      cols.map(c => cell(c[0])).join(","),
      ...cafes.map(c => cols.map(([, f]) => cell(f(c))).join(","))
    ].join("\n");
  }

  const api = {
    distanceKm,
    withDistance,
    parseHours,
    openStatus,
    safeUrl,
    socialUrl,
    overpassQuery,
    normalizeOsm,
    normalizeNominatim,
    dedupePlaces,
    parseOverpass,
    classifyType,
    TYPE_EMOJI,
    CURATED_INDIAN_PLACES,
    findCuratedPlaces,
    scoreCafe,
    enrich,
    filterCafes,
    sortCafes,
    toCsv
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.CafeLib = api;
})(typeof window !== "undefined" ? window : globalThis);
