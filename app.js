"use strict";

const API = "/api";

/* ===== state ===== */
const state = {
  cityId: localStorage.getItem("hands_city") || "",
  address: localStorage.getItem("hands_address") || "",
  name: localStorage.getItem("hands_name") || "",
  phone: localStorage.getItem("hands_phone") || "",
  cart: JSON.parse(localStorage.getItem("hands_cart") || "[]"),
  orders: JSON.parse(localStorage.getItem("hands_orders") || "[]"),
  filter: "all",
  search: "",
  citySearch: "",
  ordersTab: "active",
  ratingOrderId: null,
  ratingStars: 0
};

async function apiFetch(path, opts = {}) {
  const res = await fetch(API + path, {
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
    ...opts
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Ошибка сервера");
  return data;
}

async function syncOrders() {
  try {
    if (!state.phone) return;
    const remote = await apiFetch("/orders?phone=" + encodeURIComponent(state.phone));
    const localOnly = state.orders.filter(o =>
      o.phone === state.phone && !remote.some(r => r.id === o.id)
    );
    state.orders = [...remote, ...localOnly].sort((a, b) => b.id - a.id);
    save();
  } catch (_) { /* offline — используем localStorage */ }
}

function getCity() {
  return CITIES.find(c => c.id === state.cityId) || null;
}

function priceMult() {
  const city = getCity();
  return city ? CITY_PRICE_MULT[city.tier] || 1 : 1;
}

function servicePrice(s) {
  return Math.round(s.price * priceMult() / 10) * 10;
}

function save() {
  localStorage.setItem("hands_city", state.cityId);
  localStorage.setItem("hands_address", state.address);
  localStorage.setItem("hands_name", state.name);
  localStorage.setItem("hands_phone", state.phone);
  localStorage.setItem("hands_cart", JSON.stringify(state.cart));
  localStorage.setItem("hands_orders", JSON.stringify(state.orders));
}

function formatPrice(n, unit) {
  const s = n.toLocaleString("ru-RU") + " ₽";
  return unit ? s + " / " + unit : s;
}

function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove("show"), 2600);
}

function catColor(catId) {
  const c = CATEGORIES.find(x => x.id === catId);
  return c ? c.color : "#64748B";
}

/* ===== navigation ===== */
function goTo(screen) {
  document.querySelectorAll(".screen").forEach(s => s.classList.remove("active"));
  document.getElementById("screen-" + screen).classList.add("active");
  document.querySelectorAll(".nav-item").forEach(n => {
    n.classList.toggle("active", n.dataset.screen === screen);
  });
  document.getElementById("app").scrollTop = 0;
}

document.querySelectorAll(".nav-item").forEach(btn => {
  btn.addEventListener("click", () => goTo(btn.dataset.screen));
});
document.querySelectorAll("[data-go]").forEach(btn => {
  btn.addEventListener("click", () => goTo(btn.dataset.go));
});

/* ===== render helpers ===== */
function serviceCard(s) {
  const price = servicePrice(s);
  return `<div class="service-card" data-id="${s.id}">
    <div class="service-stripe" style="background:${catColor(s.cat)}"></div>
    <div class="service-body">
      <div>
        <div class="service-room">${s.room}</div>
        <div class="service-title">${s.title}</div>
      </div>
      <div class="service-price">${formatPrice(price, s.unit)}</div>
    </div>
  </div>`;
}

function bindServiceCards(container) {
  container.querySelectorAll(".service-card").forEach(card => {
    card.addEventListener("click", () => openService(Number(card.dataset.id)));
  });
}

/* ===== city ===== */
function renderCityUI() {
  const city = getCity();
  document.getElementById("city-count").textContent = CITIES.length;
  document.getElementById("city-text").textContent = city ? city.name : "Выберите город";
  document.getElementById("menu-city-val").textContent = city ? city.name : "Не выбран";

  const addrEl = document.getElementById("address-text");
  const addrBtn = document.getElementById("address-btn");
  if (state.address && city) {
    addrEl.textContent = state.address;
    addrBtn.classList.add("filled");
  } else if (city) {
    addrEl.textContent = "Укажите адрес в " + city.name;
    addrBtn.classList.remove("filled");
  } else {
    addrEl.textContent = "Сначала выберите город";
    addrBtn.classList.remove("filled");
  }

  document.getElementById("menu-address-val").textContent = state.address || "Не указан";
  document.getElementById("address-city-label").textContent = city ? city.name : "—";

  const note = document.getElementById("services-city-note");
  if (city) {
    note.textContent = "Цены для " + city.name + (priceMult() < 1 ? " (региональные)" : "");
  } else {
    note.textContent = "Выберите город для актуальных цен";
  }
}

function renderCityList() {
  const q = state.citySearch.toLowerCase();
  let list = CITIES;
  if (q) {
    list = CITIES.filter(c =>
      c.name.toLowerCase().includes(q) ||
      c.region.toLowerCase().includes(q)
    );
  }

  document.getElementById("city-list").innerHTML = list.length
    ? list.map(c => `
      <button class="city-item${c.id === state.cityId ? " selected" : ""}" data-city="${c.id}">
        <div>
          <div class="city-item-name">${c.name}</div>
          <div class="city-item-region">${c.region} федеральный округ</div>
        </div>
        ${c.id === state.cityId ? '<span class="city-item-check">✓</span>' : ""}
      </button>`).join("")
    : `<div class="empty-state" style="padding:32px"><p>Город не найден</p></div>`;

  document.querySelectorAll(".city-item").forEach(btn => {
    btn.addEventListener("click", () => selectCity(btn.dataset.city));
  });
}

function selectCity(id, silent) {
  if (state.cityId !== id) {
    state.cityId = id;
    state.address = "";
    save();
    renderCityUI();
    renderPopular();
    renderServices();
    renderCart();
    if (!silent) toast("Город: " + getCity().name);
  }
  closeModal("modal-city");
}

function openCityModal() {
  state.citySearch = "";
  document.getElementById("city-search").value = "";
  renderCityList();
  openModal("modal-city");
}

document.getElementById("city-btn").addEventListener("click", openCityModal);
document.getElementById("menu-city").addEventListener("click", openCityModal);
document.getElementById("city-close").addEventListener("click", () => closeModal("modal-city"));
document.getElementById("city-search").addEventListener("input", e => {
  state.citySearch = e.target.value.trim();
  renderCityList();
});

/* ===== геолокация ===== */

function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function nearestCityByCoords(lat, lon) {
  let best = null, bestD = Infinity;
  for (const c of CITIES) {
    const coords = CITY_COORDS[c.id];
    if (!coords) continue;
    const d = haversine(lat, lon, coords[0], coords[1]);
    if (d < bestD) { bestD = d; best = c; }
  }
  return best;
}

function matchCityByName(name) {
  if (!name) return null;
  const n = name.toLowerCase().trim();
  let c = CITIES.find(x => x.name.toLowerCase() === n);
  if (c) return c;
  if (n.includes("пeterburg") || n.includes("петербург") || n.includes("spb")) {
    return CITIES.find(x => x.id === "spb");
  }
  if (n.includes("нижний новгород") || n === "nizhny novgorod") {
    return CITIES.find(x => x.id === "nn");
  }
  c = CITIES.find(x => n.includes(x.name.toLowerCase()) || x.name.toLowerCase().includes(n));
  return c || null;
}

async function reverseGeocode(lat, lon) {
  const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json&accept-language=ru&zoom=10`;
  const res = await fetch(url, { headers: { "Accept-Language": "ru" } });
  if (!res.ok) throw new Error("geocode failed");
  const data = await res.json();
  const a = data.address || {};
  return a.city || a.town || a.village || a.municipality || a.county || a.state || "";
}

function showGeoOverlay(show) {
  document.getElementById("geo-overlay").classList.toggle("hidden", !show);
}

async function detectCityByGeo(silent) {
  if (!navigator.geolocation) {
    if (!silent) toast("Геолокация не поддерживается браузером");
    return null;
  }

  showGeoOverlay(true);

  return new Promise(resolve => {
    navigator.geolocation.getCurrentPosition(
      async pos => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        let city = null;

        try {
          const name = await reverseGeocode(lat, lon);
          city = matchCityByName(name);
        } catch (_) { /* fallback to coords */ }

        if (!city) city = nearestCityByCoords(lat, lon);

        showGeoOverlay(false);

        if (city) {
          selectCity(city.id, silent);
          resolve(city);
        } else {
          if (!silent) toast("Не удалось определить город");
          resolve(null);
        }
      },
      () => {
        showGeoOverlay(false);
        if (!silent) toast("Разрешите доступ к геолокации в настройках браузера");
        resolve(null);
      },
      { timeout: 15000, enableHighAccuracy: false, maximumAge: 300000 }
    );
  });
}

document.getElementById("geo-btn").addEventListener("click", () => detectCityByGeo(false));
document.getElementById("geo-btn-modal").addEventListener("click", () => detectCityByGeo(false));

/* ===== categories ===== */
function renderCategories() {
  const el = document.getElementById("categories");
  el.innerHTML = CATEGORIES.map(c =>
    `<button class="cat-item" data-cat="${c.id}">
      <div class="cat-icon-wrap" style="background:${c.color}18;color:${c.color}">${c.icon}</div>
      <span class="cat-name">${c.name}</span>
    </button>`
  ).join("");

  el.querySelectorAll(".cat-item").forEach(btn => {
    btn.addEventListener("click", () => {
      state.filter = btn.dataset.cat;
      goTo("services");
      renderServices();
    });
  });
}

/* ===== services ===== */
function renderPopular() {
  const el = document.getElementById("popular-services");
  el.innerHTML = SERVICES.filter(s => s.popular).map(serviceCard).join("");
  bindServiceCards(el);
}

function renderFilters() {
  const el = document.getElementById("filter-chips");
  const chips = [{ id: "all", name: "Все" }, ...CATEGORIES];
  el.innerHTML = chips.map(c =>
    `<button class="chip${state.filter === c.id ? " active" : ""}" data-filter="${c.id}">${c.name || c.id}</button>`
  ).join("");

  el.querySelectorAll(".chip").forEach(btn => {
    btn.addEventListener("click", () => {
      state.filter = btn.dataset.filter;
      renderServices();
    });
  });
}

function renderServices() {
  renderFilters();
  let list = SERVICES;
  if (state.filter !== "all") list = list.filter(s => s.cat === state.filter);
  if (state.search) {
    const q = state.search.toLowerCase();
    list = list.filter(s =>
      s.title.toLowerCase().includes(q) ||
      s.room.toLowerCase().includes(q)
    );
  }
  const el = document.getElementById("all-services");
  el.innerHTML = list.length
    ? list.map(serviceCard).join("")
    : `<div class="empty-state"><p>Ничего не найдено</p></div>`;
  bindServiceCards(el);
}

document.getElementById("search").addEventListener("input", e => {
  state.search = e.target.value.trim();
  renderServices();
});

/* ===== service detail ===== */
function openService(id) {
  const s = SERVICES.find(x => x.id === id);
  if (!s) return;
  const city = getCity();
  const price = servicePrice(s);

  document.getElementById("service-detail").innerHTML = `
    <div class="service-detail-room">${s.room}</div>
    <div class="service-detail-title">${s.title}</div>
    ${city ? `<div class="service-detail-city">📍 ${city.name}</div>` : `<div class="service-detail-city">Выберите город для точной цены</div>`}
    <div class="service-detail-price">${formatPrice(price, s.unit)}</div>
    <div class="service-detail-desc">${s.desc}</div>
    <button class="btn btn-primary btn-block" id="add-to-cart">Добавить в корзину</button>
  `;

  document.getElementById("add-to-cart").addEventListener("click", () => {
    if (!getCity()) { toast("Сначала выберите город"); openCityModal(); return; }
    addToCart(s);
    closeModal("modal-service");
    toast("Добавлено в корзину");
  });

  openModal("modal-service");
}

document.getElementById("service-close").addEventListener("click", () => closeModal("modal-service"));

/* ===== cart ===== */
function addToCart(service) {
  const existing = state.cart.find(c => c.id === service.id);
  if (existing) existing.qty++;
  else state.cart.push({ id: service.id, qty: 1 });
  save();
  renderCart();
}

function removeFromCart(id) {
  state.cart = state.cart.filter(c => c.id !== id);
  save();
  renderCart();
}

function cartTotal() {
  return state.cart.reduce((sum, item) => {
    const s = SERVICES.find(x => x.id === item.id);
    return sum + (s ? servicePrice(s) * item.qty : 0);
  }, 0);
}

function renderCart() {
  const badge = document.getElementById("cart-badge");
  const count = state.cart.reduce((n, c) => n + c.qty, 0);
  badge.textContent = count;
  badge.classList.toggle("hidden", count === 0);

  const empty = document.getElementById("cart-empty");
  const content = document.getElementById("cart-content");
  if (count === 0) {
    empty.classList.remove("hidden");
    content.classList.add("hidden");
    return;
  }
  empty.classList.add("hidden");
  content.classList.remove("hidden");

  document.getElementById("cart-items").innerHTML = state.cart.map(item => {
    const s = SERVICES.find(x => x.id === item.id);
    if (!s) return "";
    const price = servicePrice(s);
    return `<div class="cart-item">
      <div class="cart-item-info">
        <div class="cart-item-title">${s.title}${item.qty > 1 ? " ×" + item.qty : ""}</div>
        <div class="cart-item-price">${formatPrice(price * item.qty)}</div>
      </div>
      <button class="cart-item-remove" data-remove="${s.id}">✕</button>
    </div>`;
  }).join("");

  document.querySelectorAll("[data-remove]").forEach(btn => {
    btn.addEventListener("click", () => removeFromCart(Number(btn.dataset.remove)));
  });

  const total = cartTotal();
  document.getElementById("cart-subtotal").textContent = formatPrice(total);
  document.getElementById("cart-total").textContent = formatPrice(total);
}

/* ===== checkout ===== */
document.getElementById("btn-checkout").addEventListener("click", () => {
  if (!getCity()) { toast("Выберите город"); openCityModal(); return; }
  if (!state.address) { toast("Укажите адрес"); openModal("modal-address"); return; }

  const city = getCity();
  document.getElementById("checkout-location").innerHTML =
    `<strong>${city.name}</strong><br>${state.address}`;
  document.getElementById("checkout-name").value = state.name;
  document.getElementById("checkout-phone").value = state.phone;
  document.getElementById("checkout-total").textContent = formatPrice(cartTotal());

  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  document.getElementById("checkout-date").value = tomorrow.toISOString().slice(0, 10);
  document.getElementById("checkout-date").min = tomorrow.toISOString().slice(0, 10);

  openModal("modal-checkout");
});

document.getElementById("checkout-submit").addEventListener("click", async () => {
  const name = document.getElementById("checkout-name").value.trim();
  const phone = document.getElementById("checkout-phone").value.trim();
  const date = document.getElementById("checkout-date").value;
  const time = document.getElementById("checkout-time").value;
  const comment = document.getElementById("checkout-comment").value.trim();

  if (!name || !phone) { toast("Заполните имя и телефон"); return; }
  if (!date) { toast("Выберите дату"); return; }

  state.name = name;
  state.phone = phone;
  const city = getCity();

  const order = {
    id: Date.now(),
    city: city.name,
    cityId: city.id,
    items: state.cart.map(c => {
      const s = SERVICES.find(x => x.id === c.id);
      return { title: s.title, price: servicePrice(s), qty: c.qty };
    }),
    total: cartTotal(),
    address: state.address,
    fullAddress: city.name + ", " + state.address,
    name, phone, date, time, comment,
    status: "pending",
    master: "",
    created: new Date().toLocaleDateString("ru-RU"),
    completedAt: "",
    rating: null
  };

  try {
    await apiFetch("/orders", { method: "POST", body: JSON.stringify(order) });
  } catch (_) {
    /* сохраним локально, если сервер недоступен */
  }

  state.orders.unshift(order);
  state.cart = [];
  save();
  renderCart();
  renderOrders();
  renderProfile();
  closeModal("modal-checkout");

  document.getElementById("success-text").textContent =
    `Заказ №${order.id.toString().slice(-6)} · ${city.name} · ${formatPrice(order.total)}. Мастер свяжется по ${phone}`;
  openModal("modal-success");
});

document.getElementById("success-ok").addEventListener("click", () => {
  closeModal("modal-success");
  goTo("orders");
});

/* ===== orders ===== */
const STATUS_LABELS = {
  pending: "Ожидает подтверждения",
  confirmed: "Мастер назначен",
  done: "Выполнен"
};

function ordersForTab() {
  if (state.ordersTab === "done") {
    return state.orders.filter(o => o.status === "done");
  }
  return state.orders.filter(o => o.status !== "done");
}

function completedCount() {
  return state.orders.filter(o => o.status === "done").length;
}

function unratedCount() {
  return state.orders.filter(o => o.status === "done" && !o.rating).length;
}

function renderOrders() {
  const empty = document.getElementById("orders-empty");
  const list = document.getElementById("orders-list");
  const filtered = ordersForTab();

  document.querySelectorAll(".orders-tab").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.ordersTab === state.ordersTab);
  });

  if (filtered.length === 0) {
    empty.classList.remove("hidden");
    list.innerHTML = "";
    document.getElementById("orders-empty-text").textContent =
      state.ordersTab === "done" ? "Пока нет выполненных работ" : "Пока нет заказов";
    return;
  }
  empty.classList.add("hidden");

  list.innerHTML = filtered.map(o => {
    const ratingBlock = o.status === "done"
      ? o.rating
        ? `<div class="order-rating-done">
            <span class="order-stars">${"★".repeat(o.rating.stars)}${"☆".repeat(5 - o.rating.stars)}</span>
            <span class="order-rating-text">${o.rating.text}</span>
          </div>`
        : `<button class="btn btn-primary btn-sm btn-rate" data-rate="${o.id}">Оценить работу</button>`
      : "";

    return `<div class="order-card">
      <span class="order-status ${o.status}">${STATUS_LABELS[o.status] || o.status}</span>
      <div class="order-title">${o.items.map(i => i.title).join(", ")}</div>
      <div class="order-meta">
        ${o.created} · ${o.date}, ${o.time}<br>
        📍 ${o.fullAddress || o.address}
        ${o.master ? `<br>🔧 ${o.master}` : ""}
        ${o.completedAt ? `<br>✅ Выполнено ${o.completedAt}` : ""}
      </div>
      <div class="order-price">${formatPrice(o.total)}</div>
      ${ratingBlock}
    </div>`;
  }).join("");

  list.querySelectorAll("[data-rate]").forEach(btn => {
    btn.addEventListener("click", () => openRatingModal(Number(btn.dataset.rate)));
  });
}

function openRatingModal(orderId) {
  const order = state.orders.find(o => o.id === orderId);
  if (!order) return;
  state.ratingOrderId = orderId;
  state.ratingStars = 0;
  document.getElementById("rating-order-info").textContent =
    order.items.map(i => i.title).join(", ") + " · " + (order.master || "Мастер");
  document.getElementById("rating-text").value = "";
  document.getElementById("rating-label").textContent = "Выберите оценку";
  updateStarUI();
  openModal("modal-rating");
}

function updateStarUI() {
  document.querySelectorAll("#star-rating .star").forEach(btn => {
    const n = Number(btn.dataset.star);
    btn.classList.toggle("active", n <= state.ratingStars);
  });
  const labels = ["", "Плохо", "Так себе", "Нормально", "Хорошо", "Отлично!"];
  document.getElementById("rating-label").textContent =
    state.ratingStars ? labels[state.ratingStars] : "Выберите оценку";
}

document.querySelectorAll("#star-rating .star").forEach(btn => {
  btn.addEventListener("click", () => {
    state.ratingStars = Number(btn.dataset.star);
    updateStarUI();
  });
});

document.getElementById("rating-submit").addEventListener("click", async () => {
  const text = document.getElementById("rating-text").value.trim();
  if (!state.ratingStars) { toast("Поставьте оценку"); return; }
  if (!text) { toast("Напишите отзыв"); return; }

  try {
    const updated = await apiFetch("/orders/" + state.ratingOrderId + "/rating", {
      method: "POST",
      body: JSON.stringify({ stars: state.ratingStars, text })
    });
    const idx = state.orders.findIndex(o => o.id === state.ratingOrderId);
    if (idx >= 0) state.orders[idx] = updated;
    save();
    renderOrders();
    renderProfile();
    renderReviewsFromApi();
    closeModal("modal-rating");
    toast("Спасибо за оценку!");
  } catch (e) {
    toast(e.message || "Не удалось отправить оценку");
  }
});

document.querySelectorAll(".orders-tab").forEach(btn => {
  btn.addEventListener("click", () => {
    state.ordersTab = btn.dataset.ordersTab;
    renderOrders();
  });
});

document.getElementById("menu-completed").addEventListener("click", () => {
  state.ordersTab = "done";
  goTo("orders");
  renderOrders();
});

/* ===== reviews ===== */
function renderReviewsStatic(list) {
  document.getElementById("reviews").innerHTML = list.map(r => `
    <div class="review-card">
      <span class="review-city">${r.city}</span>
      <div class="review-meta">${r.date}, ${r.place} · ${r.price.toLocaleString("ru-RU")} ₽</div>
      <div class="review-service">${r.service}</div>
      <div class="review-text">${r.text}</div>
      <div class="review-footer">
        <span>${r.author} · ${r.master}</span>
        <span class="review-rating">★ ${r.rating}</span>
      </div>
    </div>
  `).join("");
}

async function renderReviewsFromApi() {
  try {
    const apiReviews = await apiFetch("/reviews");
    const combined = [...apiReviews, ...REVIEWS.filter(r =>
      !apiReviews.some(a => a.service === r.service && a.author === r.author)
    )].slice(0, 12);
    renderReviewsStatic(combined);
  } catch (_) {
    renderReviewsStatic(REVIEWS);
  }
}

/* ===== profile & address ===== */
function renderProfile() {
  document.getElementById("profile-name").textContent = state.name || "Гость";
  document.getElementById("profile-phone").textContent = state.phone || "+7 (___) ___-__-__";
  document.getElementById("menu-completed-val").textContent = String(completedCount());
  const unrated = unratedCount();
  document.getElementById("profile-stats").innerHTML = `
    <div class="profile-stat">
      <strong>${state.orders.length}</strong>
      <span>заказов</span>
    </div>
    <div class="profile-stat">
      <strong>${completedCount()}</strong>
      <span>выполнено</span>
    </div>
    <div class="profile-stat${unrated ? " highlight" : ""}">
      <strong>${unrated || "—"}</strong>
      <span>${unrated ? "ждут оценки" : "оценено"}</span>
    </div>
  `;
  renderCityUI();
}

function openModal(id) { document.getElementById(id).classList.remove("hidden"); }
function closeModal(id) { document.getElementById(id).classList.add("hidden"); }

document.getElementById("address-btn").addEventListener("click", () => {
  if (!getCity()) { toast("Сначала выберите город"); openCityModal(); return; }
  document.getElementById("address-input").value = state.address;
  openModal("modal-address");
});
document.getElementById("menu-address").addEventListener("click", () => {
  if (!getCity()) { toast("Сначала выберите город"); openCityModal(); return; }
  document.getElementById("address-input").value = state.address;
  openModal("modal-address");
});
document.getElementById("address-cancel").addEventListener("click", () => closeModal("modal-address"));
document.getElementById("address-save").addEventListener("click", () => {
  const val = document.getElementById("address-input").value.trim();
  if (!val) { toast("Введите адрес"); return; }
  state.address = val;
  save();
  renderProfile();
  closeModal("modal-address");
  toast("Адрес сохранён");
});

document.querySelectorAll(".modal-backdrop").forEach(bg => {
  bg.addEventListener("click", () => bg.closest(".modal").classList.add("hidden"));
});

document.getElementById("btn-edit-profile").addEventListener("click", () => {
  document.getElementById("profile-name-input").value = state.name;
  document.getElementById("profile-phone-input").value = state.phone;
  openModal("modal-profile");
});

document.getElementById("profile-cancel").addEventListener("click", () => closeModal("modal-profile"));

document.getElementById("profile-save").addEventListener("click", async () => {
  const name = document.getElementById("profile-name-input").value.trim();
  const phone = document.getElementById("profile-phone-input").value.trim();
  if (!name) { toast("Введите имя"); return; }
  if (!phone) { toast("Введите телефон"); return; }
  state.name = name;
  state.phone = phone;
  save();
  closeModal("modal-profile");
  await syncOrders();
  renderProfile();
  renderOrders();
  toast("Профиль обновлён");
});

document.getElementById("btn-urgent").addEventListener("click", () => {
  if (!getCity()) { openCityModal(); return; }
  toast("Срочный вызов — выберите услугу");
  goTo("services");
});
document.getElementById("btn-turnkey").addEventListener("click", () => window.open("https://hands.ru/", "_blank"));
document.getElementById("btn-notifications").addEventListener("click", () => toast("Пока нет новых уведомлений"));
document.getElementById("menu-bonus").addEventListener("click", () => toast("Бонусная программа — скоро"));
document.getElementById("menu-support").addEventListener("click", () => toast("Поддержка: chat@hands.ru"));

/* ===== init ===== */
renderCategories();
renderPopular();
renderServices();
renderReviewsFromApi();
renderCart();
renderOrders();
renderProfile();

syncOrders().then(() => {
  renderOrders();
  renderProfile();
  renderReviewsFromApi();
});

const boot = document.getElementById("boot-loader");
if (boot) boot.classList.add("done");

if (!state.cityId) {
  detectCityByGeo(true).then(city => {
    if (!city) setTimeout(openCityModal, 500);
  });
}

setInterval(() => syncOrders().then(() => { renderOrders(); renderProfile(); }), 15000);

/* Service worker отключён через ngrok — ломает загрузку у внешних пользователей */
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.getRegistrations().then(regs => regs.forEach(r => r.unregister()));
}
