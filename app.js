const $ = id => document.getElementById(id);
const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"];
const store = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const state = { origin: null, label: "", all: [], vis: [], selected: null, map: null, layer: null, markers: {}, tok: 0, req: 0, alts: [], open: new Set() };
const favs = new Set(store("cafeFavs", [])), ratings = store("cafeRatings", {});
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const short = n => n.split(",").slice(0, 3).join(",").trim();
const status = (html, warn) => { $("status").innerHTML = html; $("status").className = "status" + (warn ? " warn" : ""); };
const dirUrl = c => `https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lng}`;

function init() {
  ["query", "sort", "openNow", "wifi", "outdoor", "veg", "delivery", "typeFilter"].forEach(id => $(id) && $(id).addEventListener("input", () => render(true)));
  $("radius").addEventListener("input", () => ($("rv").textContent = $("radius").value));
  $("radius").addEventListener("change", () => state.origin && fetchCafes());
  $("locate").onclick = locate; $("go").onclick = geocode;
  $("place").addEventListener("keydown", e => e.key === "Enter" && geocode());
  $("surprise").onclick = surprise; $("csv").onclick = downloadCsv;
  $("status").addEventListener("click", e => e.target.id === "retry" && fetchCafes());
  $("alts").addEventListener("click", e => { const b = e.target.closest("button"); if (b) setOrigin(state.alts[+b.dataset.i]); });
  $("list").addEventListener("click", onListClick);
  $("list").addEventListener("toggle", e => { const id = e.target.closest?.(".cafe")?.dataset.id; if (id) e.target.open ? state.open.add(id) : state.open.delete(id); }, true);
  const saved = store("cafeOrigin", null);
  if (saved) { state.origin = { lat: saved.lat, lng: saved.lng }; state.label = saved.label; fetchCafes(); } else render(true);
}

function locate() {
  const tok = ++state.tok; $("alts").innerHTML = "";
  if (!navigator.geolocation || !window.isSecureContext) return status("📍 Location only works on <b>http://localhost</b> or https — not when index.html is double-clicked. Type your city instead.", true);
  status("📡 Finding you…");
  navigator.geolocation.getCurrentPosition(p => {
    if (tok !== state.tok) return;
    state.origin = { lat: p.coords.latitude, lng: p.coords.longitude }; state.label = "your location";
    const km = p.coords.accuracy / 1000; state.approx = km > 3 ? ` ⚠️ Device location accurate to ±${km.toFixed(0)} km.` : "";
    fetchCafes(); reverseLabel(tok);
  }, err => {
    if (tok !== state.tok) return;
    status(({ 1: "🚫 Location permission is blocked — allow it in browser settings,", 2: "🛰️ Couldn't resolve your location,", 3: "⏱️ Location timed out," })[err.code] + " or type your city above.", true);
  }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
}

async function reverseLabel(tok) {
  try {
    const r = await (await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&accept-language=en&lat=${state.origin.lat}&lon=${state.origin.lng}`)).json();
    if (tok === state.tok && r.display_name) {
      state.label = short(r.display_name);
      if (state.all.length) status(summary());
    }
  } catch {}
}

async function geocode() {
  const q = $("place").value.trim();
  if (!q) return;
  const tok = ++state.tok;
  status(`🔎 Searching for “${esc(q)}”…`);
  
  try {
    let places = [];
    
    // 1. Nominatim with India countrycode
    try {
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), 6000);
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&accept-language=en${$("india").checked ? "&countrycodes=in" : ""}&q=${encodeURIComponent(q)}`;
      const res = await fetch(url, { signal: ac.signal });
      clearTimeout(t);
      if (res.ok) places = await res.json();
    } catch(e) {}
    
    if (tok !== state.tok) return;

    // 2. Fallback to Photon (Komoot) for Indian localities, colonies, roads, and pincodes
    if (!places || !places.length) {
      try {
        const ac = new AbortController(), t = setTimeout(() => ac.abort(), 6000);
        const pUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=5`;
        const pRes = await fetch(pUrl, { signal: ac.signal });
        clearTimeout(t);
        if (pRes.ok) {
          const pJson = await pRes.json();
          const feats = (pJson.features || []).filter(f => {
            const [lng, lat] = f.geometry?.coordinates || [0, 0];
            if ($("india").checked) {
              const c = f.properties?.country || "";
              if (/india/i.test(c)) return true;
              return lat >= 6 && lat <= 38 && lng >= 68 && lng <= 98;
            }
            return true;
          });
          places = feats.map(f => {
            const p = f.properties || {};
            const [lng, lat] = f.geometry.coordinates;
            const parts = [p.name, p.street, p.city, p.state, p.country].filter(Boolean);
            return {
              lat: String(lat),
              lon: String(lng),
              display_name: parts.join(", ") || q
            };
          });
        }
      } catch(e) {}
    }

    if (tok !== state.tok) return;

    // 3. Fallback to Nominatim with appended ", India"
    if (!places || !places.length) {
      try {
        const ac = new AbortController(), t = setTimeout(() => ac.abort(), 6000);
        const url2 = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&accept-language=en&countrycodes=in&q=${encodeURIComponent(q + ", India")}`;
        const res2 = await fetch(url2, { signal: ac.signal });
        clearTimeout(t);
        if (res2.ok) places = await res2.json();
      } catch(e) {}
    }

    if (tok !== state.tok) return;

    // 4. Fallback to curated Indian cities & landmarks
    if (!places || !places.length) {
      const qLower = q.toLowerCase();
      const match = CafeLib.CURATED_INDIAN_PLACES.find(p => 
        p.name.toLowerCase().includes(qLower) || 
        p.address.toLowerCase().includes(qLower)
      );
      if (match) {
        places = [{ lat: String(match.lat), lon: String(match.lng), display_name: match.address || match.name }];
      }
    }

    if (!places || !places.length) {
      return status("Couldn't find that place 🙈 Add the city or area, e.g. “Boring Road, Patna” or “FC Road, Pune”.", true);
    }

    state.alts = places.slice(1);
    setOrigin(places[0]);
  } catch (err) {
    status("Place search failed — check your connection 😿", true);
  }
}

function setOrigin(r) {
  state.origin = { lat: +r.lat, lng: +r.lon };
  state.label = short(r.display_name);
  state.approx = "";
  state.selected = null;
  localStorage.setItem("cafeOrigin", JSON.stringify({ ...state.origin, label: state.label }));
  $("alts").innerHTML = state.alts.length ? "Not right? Try: " + state.alts.map((a, i) => `<button class="chip" data-i="${i}">${esc(short(a.display_name))}</button>`).join("") : "";
  fetchCafes();
}

const summary = () => `🟢 ${state.all.length} places found near <b>${esc(state.label)}</b>${state.note || ""}.${state.approx || ""}`;

async function fetchCafes() {
  const my = ++state.req;
  let r = +$("radius").value;
  state.note = "";
  
  status(`☕ Scouting local cafes, restaurants, dhabas & sweets near <b>${esc(state.label)}</b>…`);
  
  // 1. Curated verified local eateries within radius
  const curated = CafeLib.findCuratedPlaces(state.origin, r);

  // 2. Live OpenStreetMap POI Search via Nominatim Viewbox
  const d = Math.max(0.015, Math.min(0.2, (r / 111) * 1.15));
  const viewbox = `${(state.origin.lng - d).toFixed(5)},${(state.origin.lat + d).toFixed(5)},${(state.origin.lng + d).toFixed(5)},${(state.origin.lat - d).toFixed(5)}`;
  
  const categories = ["cafe", "restaurant", "dhaba", "bakery", "fast food", "sweets"];
  const nomPlaces = [];

  for (const cat of categories) {
    if (my !== state.req) return;
    try {
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), 4500);
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(cat)}&viewbox=${viewbox}&bounded=1&limit=30&addressdetails=1&extratags=1`;
      const res = await fetch(url, { signal: ac.signal });
      clearTimeout(t);
      if (res.ok) {
        const items = await res.json();
        if (Array.isArray(items)) {
          for (const it of items) {
            const norm = CafeLib.normalizeNominatim(it);
            if (norm && norm.name) nomPlaces.push(norm);
          }
        }
      }
    } catch(e) {}
  }

  if (my !== state.req) return;

  // 3. Fast Overpass query (short timeout, optional bonus)
  let overpassPlaces = [];
  try {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 3500);
    const body = "data=" + encodeURIComponent(CafeLib.overpassQuery(state.origin, r * 1000));
    for (const u of OVERPASS) {
      try {
        const res = await fetch(u, { method: "POST", body, signal: ac.signal, headers: { "Content-Type": "application/x-www-form-urlencoded" } });
        if (res.ok) {
          const json = await res.json();
          overpassPlaces = CafeLib.parseOverpass(json);
          break;
        }
      } catch(e) {}
    }
    clearTimeout(t);
  } catch(e) {}

  if (my !== state.req) return;

  // Combine and deduplicate
  let combined = CafeLib.dedupePlaces([...curated, ...nomPlaces, ...overpassPlaces]);

  // If very few places found and radius < 12km, auto widen radius for better local results
  if (combined.length < 3 && r < 12) {
    const widerR = Math.min(15, Math.max(r + 3, Math.round(r * 2)));
    $("radius").value = widerR;
    $("rv").textContent = widerR;
    state.note = ` (radius widened to ${widerR} km to discover more local gems)`;
    
    const widerCurated = CafeLib.findCuratedPlaces(state.origin, widerR);
    const dWider = Math.max(0.03, (widerR / 111) * 1.15);
    const vbWider = `${(state.origin.lng - dWider).toFixed(5)},${(state.origin.lat + dWider).toFixed(5)},${(state.origin.lng + dWider).toFixed(5)},${(state.origin.lat - dWider).toFixed(5)}`;
    
    for (const cat of ["cafe", "restaurant", "dhaba", "sweets"]) {
      try {
        const ac = new AbortController(), t = setTimeout(() => ac.abort(), 4000);
        const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(cat)}&viewbox=${vbWider}&bounded=1&limit=30&addressdetails=1&extratags=1`;
        const res = await fetch(url, { signal: ac.signal });
        clearTimeout(t);
        if (res.ok) {
          const items = await res.json();
          if (Array.isArray(items)) {
            for (const it of items) {
              const norm = CafeLib.normalizeNominatim(it);
              if (norm && norm.name) nomPlaces.push(norm);
            }
          }
        }
      } catch(e) {}
    }
    combined = CafeLib.dedupePlaces([...widerCurated, ...nomPlaces, ...overpassPlaces]);
  }

  if (my !== state.req) return;

  state.all = combined;
  render(true);
  status(state.all.length ? summary() : `😿 No places mapped near ${esc(state.label)}. Try widening the radius slider above!`, !state.all.length);
}

function visible() {
  const r = +$("radius").value, e = CafeLib.enrich(state.all, state.origin, r, ratings, favs, new Date());
  const typeEl = $("typeFilter"), typeFilter = typeEl ? typeEl.value : "";
  return CafeLib.sortCafes(CafeLib.filterCafes(e, {
    radiusKm: r,
    query: $("query").value,
    wifi: $("wifi").checked,
    outdoor: $("outdoor").checked,
    openNow: $("openNow").checked,
    veg: $("veg")?.checked,
    delivery: $("delivery")?.checked,
    typeFilter
  }), $("sort").value);
}

function render(fit) {
  const byScore = $("sort").value === "score";
  if (!state.origin) {
    state.vis = [];
    $("list").innerHTML = '<div class="card empty">👋 Type your city or area above (try “Connaught Place”, “Koramangala”, “Boring Road Patna”, “FC Road Pune”) or tap <b>Use my location</b>.</div>';
    $("count").textContent = "";
    drawMap([], fit);
    return;
  }
  state.vis = visible();
  $("count").textContent = `Showing ${state.vis.length} of ${state.all.length}`;
  $("list").innerHTML = state.vis.length
    ? state.vis.map((c, i) => card(c, i, byScore)).join("")
    : '<div class="card empty">No places match these filters 🏜️ Try a bigger radius or clear a filter.</div>';
  drawMap(state.vis, fit, byScore);
}

function card(c, i, byScore) {
  const pill = c.open === true ? '<span class="pill ok">Open now</span>' : c.open === false ? '<span class="pill no">Closed now</span>' : '<span class="pill">Hours unknown</span>';
  const typeEmoji = (CafeLib.TYPE_EMOJI || {})[c.type] || "🍴";
  const typePill = `<span class="pill type">${typeEmoji} ${esc(c.type || "eatery")}</span>`;
  const chips = [
    c.wifi && "📶 Wi-Fi",
    c.outdoor && "🌳 Outdoor",
    c.ac && "❄️ AC",
    c.veg && "🥬 Veg",
    c.wheelchair && "♿ Accessible",
    c.takeaway && "🥡 Takeaway",
    c.delivery && "🛵 Delivery",
    c.upi && "💸 UPI",
    c.brand && "🏷️ " + esc(c.brand),
    c.cuisine && "🍰 " + esc(c.cuisine)
  ].filter(Boolean).map(t => `<span class="chip">${t}</span>`).join("");
  const stars = [1, 2, 3, 4, 5].map(n => `<button class="star ${n <= c.myRating ? "on" : ""}" data-n="${n}" title="Rate ${n}">★</button>`).join("");
  const link = (u, t) => u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${t}</a>` : "";
  const ph = (c.phone || "").replace(/[^\d+]/g, "");

  return `<article class="card cafe ${state.selected === c.id ? "on" : ""}" data-id="${esc(c.id)}" style="animation-delay:${Math.min(i, 10) * 35}ms">
    ${byScore && i < 3 && c.score > 0 ? '<div class="ribbon">🏆 Top pick</div>' : ""}
    <div class="top"><h3>${esc(c.name)}</h3><div class="score" title="Recommendation score (distance, amenities, listing details, open-now, your ratings). Not customer reviews.">${c.score}</div></div>
    <div class="meta">${typePill}${pill}<span>🚶 ${c.distance.toFixed(1)} km</span><button class="fav" title="Favourite">${c.fav ? "💖" : "🤍"}</button></div>
    ${c.why && c.why.length ? `<div class="why">✨ ${c.why.map(esc).join(" · ")}</div>` : ""}
    <div class="chips">${chips}</div>
    <div class="stars" title="Your rating">${stars}<small>${c.myRating ? "your rating" : "rate it"}</small></div>
    <details ${state.open.has(c.id) ? "open" : ""}><summary>More details</summary>
      ${c.address ? `<p>📍 ${esc(c.address)}</p>` : ""}
      ${c.hours ? `<p>🕒 ${esc(c.hours)}</p>` : ""}
      ${ph ? `<p>📞 <a href="tel:${esc(ph)}">${esc(c.phone)}</a></p>` : ""}
      <p class="links">
        ${link(c.website, "🔗 Website")}
        ${link(c.instagram, "📸 Instagram")}
        ${link(c.facebook, "👍 Facebook")}
        ${link(dirUrl(c), "🧭 Directions")}
        ${link(`https://www.openstreetmap.org/?mlat=${c.lat}&mlon=${c.lng}#map=18/${c.lat}/${c.lng}`, "🗺️ OSM")}
      </p>
    </details></article>`;
}

function onListClick(e) {
  const el = e.target.closest(".cafe");
  if (!el) return;
  const id = el.dataset.id;
  if (e.target.closest(".fav")) {
    favs.has(id) ? favs.delete(id) : favs.add(id);
    localStorage.setItem("cafeFavs", JSON.stringify([...favs]));
    return render(false);
  }
  const star = e.target.closest(".star");
  if (star) {
    const n = +star.dataset.n;
    ratings[id] === n ? delete ratings[id] : (ratings[id] = n);
    localStorage.setItem("cafeRatings", JSON.stringify(ratings));
    return render(false);
  }
  if (e.target.closest("a,summary")) return;
  select(id);
}

function select(id, fromMap) {
  state.selected = id;
  const cards = [...document.querySelectorAll(".cafe")];
  cards.forEach(el => el.classList.toggle("on", el.dataset.id === id));
  Object.entries(state.markers).forEach(([k, m]) => m.getElement()?.firstChild?.classList.toggle("on", k === id));
  const c = state.vis.find(x => x.id === id);
  if (!c) return;
  if (state.map) {
    state.map.panTo([c.lat, c.lng]);
    if (!fromMap) state.markers[id]?.openPopup();
  }
  cards.find(el => el.dataset.id === id)?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
}

function surprise() {
  const pool = state.vis.filter(c => c.open !== false);
  if (!pool.length) return status("Nothing to pick yet — search a place first 🙃", true);
  const c = pool[Math.floor(Math.random() * pool.length)];
  select(c.id);
  status(`🎲 How about <b>${esc(c.name)}</b>?`);
}

function downloadCsv() {
  if (!state.vis.length) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([CafeLib.toCsv(state.vis)], { type: "text/csv" }));
  a.download = "cafes_and_restaurants.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const icon = (t, on) => L.divIcon({
  className: "",
  html: `<div class="gpin ${on ? "on" : ""}">${t}</div>`,
  iconSize: [34, 34],
  iconAnchor: [17, 30]
});

function drawMap(cafes, fit, byScore) {
  if (typeof L === "undefined") {
    $("map").innerHTML = '<div class="empty">Map library blocked 🙈 (the list still works)</div>';
    return;
  }
  if (!state.map) {
    state.map = L.map("map").setView([22.5, 79], 5);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "© OpenStreetMap contributors"
    }).addTo(state.map);
    state.layer = L.layerGroup().addTo(state.map);
  }
  state.layer.clearLayers();
  state.markers = {};
  const pts = [];
  if (state.origin) {
    L.marker([state.origin.lat, state.origin.lng], { icon: icon("🧍"), zIndexOffset: -100 }).addTo(state.layer);
    pts.push([state.origin.lat, state.origin.lng]);
  }
  cafes.forEach((c, i) => {
    const typeEmoji = (CafeLib.TYPE_EMOJI || {})[c.type] || "🍴";
    const pop = `<b>${esc(c.name)}</b><br><small>${esc(c.type || "eatery")}</small><br>${c.open === true ? "Open now" : c.open === false ? "Closed now" : "Hours unknown"} · ${c.distance.toFixed(1)} km · score ${c.score}<br><a href="${esc(dirUrl(c))}" target="_blank" rel="noopener">🧭 Directions</a>`;
    state.markers[c.id] = L.marker([c.lat, c.lng], {
      icon: icon(byScore && i < 3 ? "⭐" : typeEmoji, c.id === state.selected),
      title: c.name
    }).bindPopup(pop).on("click", () => select(c.id, true)).addTo(state.layer);
    pts.push([c.lat, c.lng]);
  });
  if (fit && pts.length > 1) state.map.fitBounds(pts, { padding: [30, 30], maxZoom: 16 });
  else if (fit && pts.length === 1) state.map.setView(pts[0], 14);
}

init();
