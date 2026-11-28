const assert = require("assert"), L = require("./lib.js");
const o = { lat: 30.33, lng: 76.4 };
const at = (d, h, m = 0) => new Date(2026, 10, d, h, m); // Nov 4 2026 = Wed, 7 = Sat, 8 = Sun, 9 = Mon, 10 = Tue

// --- distance
assert(Math.abs(L.distanceKm({lat:0,lng:0},{lat:1,lng:0}) - 111.19) < .5);

// --- opening hours
const st = (s, d) => L.openStatus(s, d).open;
assert.strictEqual(st("Mo-Su 08:00-22:00", at(4,10)), true);
assert.strictEqual(st("Mo-Su 08:00-22:00", at(4,23)), false);
assert.strictEqual(st("Mo-Fr 09:00-18:00; Sa 10:00-14:00; Su off", at(8,11)), false, "Sunday off");
assert.strictEqual(st("Mo-Fr 09:00-18:00; Sa 10:00-14:00; Su off", at(7,11)), true);
assert.strictEqual(st("Mo-Fr 09:00-18:00; Sa 10:00-14:00; Su off", at(7,15)), false);
assert.strictEqual(st("Mo-Su 08:00-22:00; Su off", at(8,12)), false, "later rule overrides");
assert.strictEqual(st("Mo-Su 18:00-02:00", at(10,1)), true, "overnight spill");
assert.strictEqual(st("Mo-Su 18:00-02:00", at(10,3)), false);
assert.strictEqual(st("Mo-Su 18:00-02:00", at(10,19)), true);
assert.strictEqual(st("24/7", at(4,3)), true);
assert.strictEqual(st("09:00-17:00", at(4,12)), true, "no days = daily");
assert.strictEqual(st("Mo-Su 08:00-22:00, PH off", at(4,10)), null, "unsupported => unknown, never wrong");
["", "sunrise-sunset", "Mo-Fr 09:00-18:00, Sa 10:00-14:00", "Xx 09:00-10:00", "Mo 09:00-18:00+"].forEach(s => assert.strictEqual(st(s, at(4,10)), null, s));

// --- urls
assert.strictEqual(L.safeUrl("javascript:alert(1)"), "");
assert.strictEqual(L.safeUrl("example.com/menu"), "https://example.com/menu");
assert.strictEqual(L.safeUrl("http://a.in"), "http://a.in");
assert.strictEqual(L.socialUrl("@chaayos","https://instagram.com/"), "https://instagram.com/chaayos");
assert.strictEqual(L.socialUrl("bad handle!","x"), "");

// --- overpass query format
const q = L.overpassQuery(o, 2999.6);
assert(/around:3000,30.33,76.4/.test(q), "correct radius and coords");
assert(/amenity.*cafe/.test(q), "includes cafes");
assert(/amenity.*restaurant/.test(q), "includes restaurants");
assert(/amenity.*fast_food/.test(q), "includes fast food");
assert(/shop.*bakery/.test(q), "includes bakery");
assert(/shop.*tea/.test(q), "includes tea");
assert(/shop.*coffee/.test(q), "includes coffee");
assert(/shop.*sweets/.test(q), "includes sweets");

// --- type classification
assert.strictEqual(L.classifyType({ amenity: "cafe" }), "cafe");
assert.strictEqual(L.classifyType({ amenity: "restaurant" }), "restaurant");
assert.strictEqual(L.classifyType({ amenity: "fast_food" }), "fast food");
assert.strictEqual(L.classifyType({ shop: "bakery" }), "bakery");
assert.strictEqual(L.classifyType({ shop: "tea" }), "tea stall");
assert.strictEqual(L.classifyType({ amenity: "ice_cream" }), "ice cream");
assert.strictEqual(L.classifyType({ shop: "confectionery" }), "sweet shop");
assert.strictEqual(L.classifyType({ name: "Pehalwan Dhaba" }), "dhaba");
assert.strictEqual(L.classifyType({ name: "Aggarwal Mithai Bhandar" }), "sweet shop");
assert.strictEqual(L.classifyType({ name: "Chaayos", amenity: "cafe" }), "cafe");
assert.strictEqual(L.classifyType({ name: "Sharma Chai Tapri" }), "tea stall");
assert.strictEqual(L.classifyType({ name: "Fresh Juice Corner" }), "juice bar");
assert.strictEqual(L.classifyType({ name: "Glen's Bakehouse", shop: "bakery" }), "bakery");

// --- osm parsing
const sample = { elements: [
 { type:"node", id:1, lat:30.331, lon:76.401, tags:{ name:"Brew Haus", "addr:housenumber":"12", "addr:street":"Leela Bhawan", "addr:city":"Patiala", internet_access:"wlan", outdoor_seating:"yes", "diet:vegetarian":"yes", "payment:upi":"yes", cuisine:"coffee_shop;dessert;pizza", opening_hours:"Mo-Su 08:00-22:00", phone:"+91 175 123", "contact:instagram":"@brewhaus" } },
 { type:"way", id:2, center:{ lat:30.34, lon:76.41 }, tags:{ name:"Zed Cafe", website:"javascript:alert(1)" } },
 { type:"node", id:3, lat:30.34, lon:76.41, tags:{ name:"zed cafe" } },
 { type:"node", id:4, lat:30.3, lon:76.4, tags:{ amenity:"cafe" } },
 { type:"way", id:5, tags:{ name:"Centerless" } }
] };
const c = L.parseOverpass(sample);
assert.strictEqual(c.length, 2, "drops unnamed, centerless, duplicates");
assert.deepStrictEqual([c[0].id,c[0].address,c[0].wifi,c[0].outdoor,c[0].veg,c[0].upi,c[0].cuisine,c[0].instagram], ["osm-node-1","12 Leela Bhawan, Patiala",true,true,true,true,"coffee shop, dessert, pizza","https://instagram.com/brewhaus"]);
assert.strictEqual(c[1].lat, 30.34);
assert.strictEqual(c[1].website, "");

// --- Indian restaurant parsing
const indianSample = { elements: [
  { type:"node", id:10, lat:28.63, lon:77.22, tags:{ name:"Karim's", amenity:"restaurant", cuisine:"mughlai;kebab", delivery:"yes", "diet:vegetarian":"no", opening_hours:"Mo-Su 11:00-23:00" } },
  { type:"node", id:11, lat:28.631, lon:77.221, tags:{ name:"Sagar Ratna", amenity:"restaurant", cuisine:"south_indian;dosa;idli", "diet:vegetarian":"yes", "payment:upi":"yes", air_conditioning:"yes" } },
  { type:"node", id:12, lat:28.632, lon:77.222, tags:{ name:"Bikanervala", shop:"confectionery", cuisine:"mithai;chaat", "diet:vegetarian":"yes", "payment:upi":"yes" } },
  { type:"node", id:13, lat:28.633, lon:77.223, tags:{ name:"Amrik Sukhdev Dhaba", amenity:"restaurant", cuisine:"north_indian;punjabi", outdoor_seating:"yes" } },
  { type:"node", id:14, lat:28.634, lon:77.224, tags:{ name:"Baskin Robbins", amenity:"ice_cream", brand:"Baskin Robbins" } },
  { type:"node", id:15, lat:28.635, lon:77.225, tags:{ name:"Chai Point", shop:"tea", takeaway:"yes" } },
] };
const ind = L.parseOverpass(indianSample);
assert.strictEqual(ind.length, 6, "all 6 Indian eateries parsed");
assert.strictEqual(ind[0].type, "restaurant");
assert(ind[0].cuisine.includes("mughlai"));
assert.strictEqual(ind[1].type, "restaurant");
assert(ind[1].veg);
assert(ind[1].upi);
assert.strictEqual(ind[2].type, "sweet shop");
assert(ind[2].veg);
assert.strictEqual(ind[3].type, "dhaba");
assert(ind[3].outdoor);
assert.strictEqual(ind[4].type, "ice cream");
assert.strictEqual(ind[4].brand, "Baskin Robbins");
assert.strictEqual(ind[5].type, "tea stall");
assert(ind[5].takeaway);

// --- Nominatim POI normalizer (essential for all of India)
const nomItem = {
  place_id: 12345,
  osm_type: "node",
  osm_id: 998877,
  lat: "25.611",
  lon: "85.121",
  category: "amenity",
  type: "cafe",
  name: "Tan Coffee Cafe",
  display_name: "Tan Coffee Cafe, Boring Road, Anandpuri, Patna, Bihar, 800001, India",
  address: { road: "Boring Road", suburb: "Anandpuri", city: "Patna", state: "Bihar" },
  extratags: {
    cuisine: "coffee;continental",
    opening_hours: "Mo-Su 10:00-22:00",
    "payment:upi": "yes",
    outdoor_seating: "yes",
    "diet:vegetarian": "yes"
  }
};
const nomNorm = L.normalizeNominatim(nomItem);
assert.strictEqual(nomNorm.name, "Tan Coffee Cafe");
assert.strictEqual(nomNorm.type, "cafe");
assert.strictEqual(nomNorm.lat, 25.611);
assert.strictEqual(nomNorm.lng, 85.121);
assert.strictEqual(nomNorm.upi, true);
assert.strictEqual(nomNorm.veg, true);
assert.strictEqual(nomNorm.outdoor, true);
assert(nomNorm.address.includes("Boring Road"));

// --- Deduplication
const dupList = [
  { name: "Blue Tokai Coffee", lat: 19.055, lng: 72.828 },
  { name: "Blue Tokai Coffee Roasters", lat: 19.055, lng: 72.828 },
  { name: "Subko Coffee", lat: 19.056, lng: 72.829 }
];
const deduped = L.dedupePlaces(dupList);
assert.strictEqual(deduped.length, 2, "deduplicates same name/location within 35m");

// --- Curated all-India database
assert(L.CURATED_INDIAN_PLACES.length >= 40, "curated database has 40+ iconic places across India");
// Delhi check
const cpNear = L.findCuratedPlaces({ lat: 28.6315, lng: 77.2190 }, 3);
assert(cpNear.length >= 3, "finds curated places in Connaught Place, Delhi");
// Bangalore check
const blrNear = L.findCuratedPlaces({ lat: 12.934, lng: 77.620 }, 5);
assert(blrNear.length >= 2, "finds curated places in Koramangala, Bangalore");
// Mumbai check
const mumNear = L.findCuratedPlaces({ lat: 18.922, lng: 72.831 }, 3);
assert(mumNear.length >= 2, "finds curated places in Colaba, Mumbai");
// Pune check
const puneNear = L.findCuratedPlaces({ lat: 18.520, lng: 73.841 }, 3);
assert(puneNear.length >= 2, "finds curated places near FC Road, Pune");
// Ludhiana check
const ldhNear = L.findCuratedPlaces({ lat: 30.900, lng: 75.830 }, 5);
assert(ldhNear.length >= 2, "finds curated places in Ludhiana");
// Kolkata check
const kolNear = L.findCuratedPlaces({ lat: 22.553, lng: 88.353 }, 3);
assert(kolNear.length >= 2, "finds curated places in Park Street, Kolkata");
// Patna check
const patNear = L.findCuratedPlaces({ lat: 25.614, lng: 85.122 }, 5);
assert(patNear.length >= 2, "finds curated places in Patna");
// Kochi check
const kochiNear = L.findCuratedPlaces({ lat: 9.967, lng: 76.242 }, 5);
assert(kochiNear.length >= 1, "finds curated places in Kochi");
// Jaipur check
const jprNear = L.findCuratedPlaces({ lat: 26.910, lng: 75.800 }, 5);
assert(jprNear.length >= 2, "finds curated places in Jaipur");

// --- scoring / filtering / sorting
const R = 3, d = L.enrich(c, o, R, {}, new Set(), at(4,10));
assert(d[0].score > d[1].score && d[0].why.includes("🕒 Open now") && d[0].why.length <= 4 && d.every(x => x.score >= 0 && x.score <= 100));
const rated = L.enrich(c, o, R, { "osm-way-2": 5 }, new Set(["osm-way-2"]), at(4,10));
assert(rated[1].score > d[1].score && rated[1].why[0] === "💖 Your favourite");
assert(L.enrich(c, o, R, {}, new Set(), at(4,23))[0].score < d[0].score, "closed lowers score");
assert.strictEqual(L.sortCafes(d,"score")[0].name, "Brew Haus");
assert.strictEqual(L.sortCafes(rated,"mine")[0].name, "Zed Cafe");
assert.deepStrictEqual(L.sortCafes(d,"name").map(x=>x.name), ["Brew Haus","Zed Cafe"]);
assert.strictEqual(L.filterCafes(d,{radiusKm:9,wifi:true}).length, 1);
assert.strictEqual(L.filterCafes(d,{radiusKm:9,openNow:true}).length, 1);
assert.strictEqual(L.filterCafes(d,{radiusKm:.1}).length, 0);
assert.strictEqual(L.filterCafes(d,{radiusKm:9,query:"ZED"}).length, 1);

// --- filters: veg, delivery, type, cuisine
const delhiOrigin = { lat: 28.63, lng: 77.22 };
const indE = L.enrich(ind, delhiOrigin, 5, {}, new Set(), at(4,12));
const vegCount = indE.filter(x => x.veg).length;
assert.strictEqual(L.filterCafes(indE,{radiusKm:5,veg:true}).length, vegCount, "veg filter matches veg count");
assert.strictEqual(L.filterCafes(indE,{radiusKm:5,delivery:true}).length, 1, "delivery filter: Karim's only");
assert.strictEqual(L.filterCafes(indE,{radiusKm:5,typeFilter:"restaurant"}).length, 2, "type filter: restaurant (Karim's, Sagar Ratna)");
assert.strictEqual(L.filterCafes(indE,{radiusKm:5,typeFilter:"sweet shop"}).length, 1, "type filter: sweet shop");
assert.strictEqual(L.filterCafes(indE,{radiusKm:5,typeFilter:"dhaba"}).length, 1, "type filter: dhaba");
assert.strictEqual(L.filterCafes(indE,{radiusKm:5,typeFilter:"ice cream"}).length, 1, "type filter: ice cream");
assert.strictEqual(L.filterCafes(indE,{radiusKm:5,typeFilter:"tea stall"}).length, 1, "type filter: tea stall");
assert.strictEqual(L.filterCafes(indE,{radiusKm:5,query:"mughlai"}).length, 1, "search by cuisine");
assert.strictEqual(L.filterCafes(indE,{radiusKm:5,query:"dhaba"}).length, 1, "search by type name");

// --- TYPE_EMOJI exists for all types
["cafe","restaurant","fast food","bakery","sweet shop","tea stall","juice bar","ice cream","dhaba","eatery"].forEach(t => assert(L.TYPE_EMOJI[t], "emoji for " + t));

// --- csv export
const csv = L.toCsv(L.enrich([{ ...c[0], name: '=HYPERLINK("x")', address: 'A, "B"' }], o, R, {}, new Set(), at(4,10)));
assert(csv.includes(`"'=HYPERLINK(""x"")"`) && csv.includes('"A, ""B"""') && csv.split("\n").length === 2);
assert(csv.includes('"Type"'), "CSV has Type column");

console.log("ALL TESTS PASSED ✅");
