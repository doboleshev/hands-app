"use strict";

const ADMIN_KEY_STORAGE = "hands_admin_key";
const API = "/api";

let adminKey = sessionStorage.getItem(ADMIN_KEY_STORAGE) || "";
let orders = [];
let statusFilter = "all";
let cityFilter = "all";
let orderSearch = "";

function cityKey(o) {
  return o.cityId || o.city || "unknown";
}

function cityCounts() {
  const map = {};
  for (const o of orders) {
    const key = cityKey(o);
    if (!map[key]) {
      map[key] = { id: key, name: o.city || key, total: 0, pending: 0, confirmed: 0, done: 0 };
    }
    map[key].total++;
    if (o.status === "pending") map[key].pending++;
    if (o.status === "confirmed") map[key].confirmed++;
    if (o.status === "done") map[key].done++;
  }
  return Object.values(map).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "ru"));
}

function cityChipHtml(activeId, targetId) {
  const counts = cityCounts();
  const parts = [
    `<button class="city-chip${activeId === "all" ? " active" : ""}" data-city="all">
      Все города <span class="chip-count">${orders.length}</span>
    </button>`
  ];
  for (const c of counts) {
    parts.push(`<button class="city-chip${activeId === c.id ? " active" : ""}" data-city="${c.id}">
      ${c.name} <span class="chip-count">${c.total}</span>
      ${c.pending ? `<span class="chip-alert" title="Ожидают">${c.pending}</span>` : ""}
    </button>`);
  }
  return parts.join("");
}

function bindCityChips(container, onSelect) {
  container.querySelectorAll(".city-chip").forEach(btn => {
    btn.addEventListener("click", () => {
      cityFilter = btn.dataset.city;
      onSelect();
    });
  });
}

function renderCityFilters() {
  const ordersEl = document.getElementById("city-filters");
  const reviewsEl = document.getElementById("reviews-city-filters");
  if (ordersEl) {
    ordersEl.innerHTML = cityChipHtml(cityFilter, cityFilter);
    bindCityChips(ordersEl, () => {
      renderCityFilters();
      renderOrdersTable();
      renderReviews();
    });
  }
  if (reviewsEl) {
    reviewsEl.innerHTML = cityChipHtml(cityFilter, cityFilter);
    bindCityChips(reviewsEl, () => {
      renderCityFilters();
      renderOrdersTable();
      renderReviews();
    });
  }
}

function renderCityStats() {
  const el = document.getElementById("city-stats-grid");
  const counts = cityCounts();
  if (!counts.length) {
    el.innerHTML = `<div class="empty">Нет заказов</div>`;
    return;
  }
  el.innerHTML = counts.map(c => `
    <button class="city-stat-card" data-city="${c.id}">
      <div class="city-stat-name">${c.name}</div>
      <div class="city-stat-num">${c.total}</div>
      <div class="city-stat-bars">
        ${c.pending ? `<span class="bar pending" title="Ожидают">${c.pending}</span>` : ""}
        ${c.confirmed ? `<span class="bar confirmed" title="В работе">${c.confirmed}</span>` : ""}
        ${c.done ? `<span class="bar done" title="Выполнено">${c.done}</span>` : ""}
      </div>
    </button>
  `).join("");

  el.querySelectorAll(".city-stat-card").forEach(btn => {
    btn.addEventListener("click", () => {
      cityFilter = btn.dataset.city;
      document.querySelector('.nav-btn[data-tab="orders"]').click();
      renderCityFilters();
      renderOrdersTable();
      renderReviews();
    });
  });
}

function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove("show"), 2600);
}

async function api(path, opts = {}) {
  const headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
  if (adminKey) headers["X-Admin-Key"] = adminKey;
  const res = await fetch(API + path, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Ошибка запроса");
  return data;
}

function formatPrice(n) {
  return n.toLocaleString("ru-RU") + " ₽";
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const STATUS_LABELS = {
  pending: "Ожидает",
  confirmed: "Мастер назначен",
  done: "Выполнен"
};

function showApp(show) {
  document.getElementById("login-screen").classList.toggle("hidden", show);
  document.getElementById("admin-app").classList.toggle("hidden", !show);
}

async function login() {
  adminKey = document.getElementById("admin-key").value.trim();
  if (!adminKey) { toast("Введите ключ"); return; }
  try {
    await api("/stats");
    sessionStorage.setItem(ADMIN_KEY_STORAGE, adminKey);
    showApp(true);
    await refreshAll();
    toast("Добро пожаловать");
  } catch {
    adminKey = "";
    sessionStorage.removeItem(ADMIN_KEY_STORAGE);
    toast("Неверный ключ доступа");
  }
}

function logout() {
  adminKey = "";
  sessionStorage.removeItem(ADMIN_KEY_STORAGE);
  showApp(false);
  document.getElementById("admin-key").value = "";
}

async function loadOrders() {
  orders = await api("/orders");
}

async function loadStats() {
  return api("/stats");
}

function renderStats(stats) {
  document.getElementById("stats-grid").innerHTML = `
    <div class="stat-card"><div class="stat-val">${stats.total}</div><div class="stat-lbl">Всего заказов</div></div>
    <div class="stat-card warn"><div class="stat-val">${stats.pending}</div><div class="stat-lbl">Ожидают</div></div>
    <div class="stat-card info"><div class="stat-val">${stats.confirmed}</div><div class="stat-lbl">В работе</div></div>
    <div class="stat-card ok"><div class="stat-val">${stats.done}</div><div class="stat-lbl">Выполнено</div></div>
    <div class="stat-card accent"><div class="stat-val">★ ${stats.avgRating || "—"}</div><div class="stat-lbl">${stats.rated} оценок</div></div>
  `;
}

function orderRow(o, showCity) {
  const items = o.items.map(i => i.title + (i.qty > 1 ? " ×" + i.qty : "")).join(", ");
  const rating = o.rating
    ? `<span class="rating-badge">★ ${o.rating.stars}</span>`
    : o.status === "done"
      ? `<span class="rating-badge muted">Без оценки</span>`
      : "";

  const reviewBlock = o.rating && o.rating.text
    ? `<div class="order-review">
        <div class="order-review-head">
          <span class="order-review-stars">${"★".repeat(o.rating.stars)}${"☆".repeat(5 - o.rating.stars)}</span>
          ${o.rating.createdAt ? `<span class="order-review-date">${o.rating.createdAt}</span>` : ""}
        </div>
        <div class="order-review-text">${escapeHtml(o.rating.text)}</div>
      </div>`
    : "";

  const actions = [];
  if (o.status === "pending") {
    actions.push(`<button class="btn btn-sm btn-info" data-action="confirmed" data-id="${o.id}">Назначить мастера</button>`);
  }
  if (o.status === "confirmed") {
    actions.push(`<button class="btn btn-sm btn-ok" data-action="done" data-id="${o.id}">Завершить</button>`);
  }
  if (o.status === "done" && o.status !== "pending") {
    actions.push(`<button class="btn btn-sm btn-ghost" data-action="pending" data-id="${o.id}">Вернуть в ожидание</button>`);
  }

  return `<div class="order-row" data-id="${o.id}">
    <div class="order-row-top">
      <span class="order-id">#${String(o.id).slice(-6)}</span>
      ${showCity ? `<span class="city-badge">${o.city}</span>` : ""}
      <span class="status-pill ${o.status}">${STATUS_LABELS[o.status]}</span>
      ${rating}
    </div>
    <div class="order-row-title">${items}</div>
    <div class="order-row-meta">
      <span>👤 ${o.name} · ${o.phone}</span>
      <span>📍 ${o.fullAddress || o.address}</span>
      <span>📅 ${o.date}, ${o.time}</span>
      ${o.master ? `<span>🔧 ${o.master}</span>` : ""}
    </div>
    ${reviewBlock}
    <div class="order-row-foot">
      <strong>${formatPrice(o.total)}</strong>
      <div class="order-actions">${actions.join("")}</div>
    </div>
  </div>`;
}

function filteredOrders() {
  let list = orders;
  if (cityFilter !== "all") list = list.filter(o => cityKey(o) === cityFilter);
  if (statusFilter !== "all") list = list.filter(o => o.status === statusFilter);
  if (orderSearch) {
    const q = orderSearch.toLowerCase();
    list = list.filter(o =>
      o.name.toLowerCase().includes(q) ||
      o.phone.includes(q) ||
      o.city.toLowerCase().includes(q) ||
      (o.fullAddress || o.address || "").toLowerCase().includes(q) ||
      o.items.some(i => i.title.toLowerCase().includes(q))
    );
  }
  return list;
}

function renderOrdersGrouped(list, el) {
  const groups = new Map();
  for (const o of list) {
    const key = cityKey(o);
    if (!groups.has(key)) groups.set(key, { name: o.city, orders: [] });
    groups.get(key).orders.push(o);
  }

  const sorted = [...groups.entries()].sort((a, b) => b[1].orders.length - a[1].orders.length);
  el.innerHTML = sorted.map(([, g]) => `
    <div class="city-group">
      <div class="city-group-head">
        <span class="city-group-name">📍 ${g.name}</span>
        <span class="city-group-count">${g.orders.length}</span>
      </div>
      ${g.orders.map(o => orderRow(o, false)).join("")}
    </div>
  `).join("");
  bindOrderActions(el);
}

function renderOrdersTable() {
  const list = filteredOrders();
  const el = document.getElementById("orders-table");
  if (!list.length) {
    el.innerHTML = `<div class="empty">Заказов нет</div>`;
    return;
  }

  const groupByCity = cityFilter === "all" && !orderSearch;
  if (groupByCity) {
    renderOrdersGrouped(list, el);
    return;
  }

  el.innerHTML = list.map(o => orderRow(o, cityFilter === "all")).join("");
  bindOrderActions(el);
}

function renderDashboardOrders() {
  const el = document.getElementById("dashboard-orders");
  const recent = orders.slice(0, 8);
  if (!recent.length) {
    el.innerHTML = `<div class="empty">Пока нет заказов</div>`;
    return;
  }
  renderOrdersGrouped(recent, el);
}

function bindOrderActions(container) {
  container.querySelectorAll("[data-action]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.id);
      const action = btn.dataset.action;
      if (action === "confirmed") {
        const master = prompt("Имя мастера:", "Мастер");
        if (master === null) return;
        try {
          await api("/orders/" + id, {
            method: "PATCH",
            body: JSON.stringify({ status: "confirmed", master: master.trim() || "Мастер" })
          });
          toast("Мастер назначен");
          await refreshAll();
        } catch (e) { toast(e.message); }
        return;
      }
      try {
        await api("/orders/" + id, {
          method: "PATCH",
          body: JSON.stringify({ status: action })
        });
        toast(action === "done" ? "Заказ выполнен" : "Статус обновлён");
        await refreshAll();
      } catch (e) { toast(e.message); }
    });
  });
}

async function renderReviews() {
  const reviews = await api("/reviews");
  const el = document.getElementById("reviews-list");
  const list = cityFilter === "all"
    ? reviews
    : reviews.filter(r => {
        const city = cityCounts().find(c => c.id === cityFilter);
        return city && r.city === city.name;
      });

  if (!list.length) {
    el.innerHTML = `<div class="empty">${cityFilter === "all" ? "Отзывов пока нет" : "Нет отзывов в этом городе"}</div>`;
    return;
  }
  el.innerHTML = list.map(r => `
    <div class="review-item">
      <div class="review-head">
        <span class="review-stars">${"★".repeat(Math.round(r.rating))}${"☆".repeat(5 - Math.round(r.rating))}</span>
        <span class="review-date">${r.date}</span>
      </div>
      <div class="review-service">${r.service}</div>
      <div class="review-text">${r.text}</div>
      <div class="review-foot">${r.author} · ${r.city} · ${r.master} · ${r.price.toLocaleString("ru-RU")} ₽</div>
    </div>
  `).join("");
}

async function refreshAll() {
  await loadOrders();
  const stats = await loadStats();
  renderStats(stats);
  renderCityStats();
  renderCityFilters();
  renderDashboardOrders();
  renderOrdersTable();
  await renderReviews();
}

document.getElementById("login-btn").addEventListener("click", login);
document.getElementById("admin-key").addEventListener("keydown", e => {
  if (e.key === "Enter") login();
});
document.getElementById("logout-btn").addEventListener("click", logout);
document.getElementById("refresh-btn").addEventListener("click", () => refreshAll().then(() => toast("Обновлено")));

document.querySelectorAll(".nav-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".nav-btn").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".tab").forEach(t => t.classList.remove("active"));
    btn.classList.add("active");
    const tab = document.getElementById("tab-" + btn.dataset.tab);
    tab.classList.add("active");
    const titles = { dashboard: "Дашборд", orders: "Заказы", reviews: "Отзывы" };
    document.getElementById("page-title").textContent = titles[btn.dataset.tab];
  });
});

document.querySelectorAll(".filter-tab").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".filter-tab").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    statusFilter = btn.dataset.status;
    renderOrdersTable();
  });
});

document.getElementById("order-search").addEventListener("input", e => {
  orderSearch = e.target.value.trim();
  renderOrdersTable();
});

if (adminKey) {
  api("/stats").then(() => {
    showApp(true);
    refreshAll();
  }).catch(() => {
    adminKey = "";
    sessionStorage.removeItem(ADMIN_KEY_STORAGE);
  });
}
