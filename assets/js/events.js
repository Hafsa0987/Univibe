let allEvents = [];
let quickRange = "all";
let viewMode = "grid";
let calMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
const grid = document.getElementById("eventsGrid");
function renderEvents() {
  const term = document.getElementById("searchEvents").value.toLowerCase();
  const category = document.getElementById("categoryFilter").value;
  let list = allEvents.filter(
    (e) =>
      (!category || e.category === category) &&
      inRange(e) &&
      `${e.title} ${e.venue} ${e.university || ""} ${e.description}`
        .toLowerCase()
        .includes(term),
  );
  if (document.getElementById("sortEvents").value === "seats")
    list.sort((a, b) => b.seats_left - a.seats_left);
  else list.sort((a, b) => a.event_date.localeCompare(b.event_date));
  document.getElementById("eventCount").textContent =
    `${list.length} event${list.length === 1 ? "" : "s"} found`;
  if (viewMode === "calendar") {
    grid.className = "calendar-wrap";
    grid.innerHTML = calendarHtml(list);
    return;
  }
  grid.className = "grid event-grid";
  grid.innerHTML =
    list.map(eventCard).join("") ||
    '<div class="empty">No events match your search. Try another keyword or category.</div>';
}
function inRange(e) {
  const d = new Date(`${e.event_date}T00:00:00`),
    t0 = new Date();
  t0.setHours(0, 0, 0, 0);
  if (quickRange === "saved") return window.UV && UV.isSaved(e.id);
  if (quickRange === "week")
    return d >= t0 && d <= new Date(t0.getTime() + 7 * 864e5);
  if (quickRange === "month")
    return d >= t0 && d <= new Date(t0.getTime() + 31 * 864e5);
  return true;
}
function calendarHtml(list) {
  const y = calMonth.getFullYear(),
    m = calMonth.getMonth();
  const first = new Date(y, m, 1),
    days = new Date(y, m + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7; // Monday first
  const byDay = {};
  list.forEach((e) => {
    const d = new Date(`${e.event_date}T00:00:00`);
    if (d.getFullYear() === y && d.getMonth() === m)
      (byDay[d.getDate()] ||= []).push(e);
  });
  const today = new Date();
  let cells = "";
  for (let i = 0; i < lead; i++) cells += '<div class="cal-cell blank"></div>';
  for (let d = 1; d <= days; d++) {
    const isToday =
      today.getFullYear() === y &&
      today.getMonth() === m &&
      today.getDate() === d;
    cells += `<div class="cal-cell${isToday ? " today" : ""}"><span class="cal-num">${d}</span>${(
      byDay[d] || []
    )
      .slice(0, 3)
      .map(
        (e) =>
          `<a class="cal-ev" href="${PAGES}event-details.html?id=${e.id}" title="${escapeHtml(e.title)}">${escapeHtml(e.title)}</a>`,
      )
      .join(
        "",
      )}${(byDay[d] || []).length > 3 ? `<small class="cal-more">+${byDay[d].length - 3} more</small>` : ""}</div>`;
  }
  const label = calMonth.toLocaleString("en", {
    month: "long",
    year: "numeric",
  });
  return `<div class="cal-head"><button type="button" class="cal-nav" data-cal="-1" aria-label="Previous month">‹</button><h3>${label}</h3><button type="button" class="cal-nav" data-cal="1" aria-label="Next month">›</button></div><div class="cal-grid">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((x) => `<div class="cal-dow">${x}</div>`).join("")}${cells}</div>`;
}
(function injectExtras() {
  const filters = document.querySelector(".filters");
  if (!filters) return;
  const bar = document.createElement("div");
  bar.className = "quick-bar";
  bar.innerHTML = `<div class="chip-row">${[
    ["all", "Any time"],
    ["week", "This week"],
    ["month", "This month"],
    ["saved", "♥ Saved"],
  ]
    .map(
      ([v, t]) =>
        `<button type="button" class="chip${v === "all" ? " on" : ""}" data-range="${v}">${t}</button>`,
    )
    .join(
      "",
    )}</div><div class="view-toggle"><button type="button" class="on" data-view="grid">Grid</button><button type="button" data-view="calendar">Calendar</button></div>`;
  filters.after(bar);
  bar.addEventListener("click", (ev) => {
    const r = ev.target.closest("[data-range]"),
      v = ev.target.closest("[data-view]");
    if (r) {
      quickRange = r.dataset.range;
      bar
        .querySelectorAll("[data-range]")
        .forEach((b) => b.classList.toggle("on", b === r));
      renderEvents();
    }
    if (v) {
      viewMode = v.dataset.view;
      bar
        .querySelectorAll("[data-view]")
        .forEach((b) => b.classList.toggle("on", b === v));
      renderEvents();
    }
  });
  document.addEventListener("click", (ev) => {
    const n = ev.target.closest("[data-cal]");
    if (!n) return;
    calMonth = new Date(
      calMonth.getFullYear(),
      calMonth.getMonth() + Number(n.dataset.cal),
      1,
    );
    renderEvents();
  });
  document.addEventListener("uv:saved", () => {
    if (quickRange === "saved") renderEvents();
  });
})();
api("events")
  .then((r) => {
    allEvents = r.events;
    renderEvents();
  })
  .catch(
    (e) =>
      (grid.innerHTML = `<div class="empty">${escapeHtml(e.message)}. Make sure you imported database.sql.</div>`),
  );
["searchEvents", "categoryFilter", "sortEvents"].forEach((id) =>
  document
    .getElementById(id)
    .addEventListener(id === "searchEvents" ? "input" : "change", renderEvents),
);

// Adapt the explore navigation to the current signed-in session.
(async function updateExploreHeader() {
  const actions = document.getElementById("eventNavActions");
  if (!actions) return;
  try {
    const result = await api("profile");
    const user = result.user;
    // The account dropdown (account-menu.js) replaces Login / Sign up in the header.
    const add = document.querySelector(".banner-add");
    if (add) {
      add.href =
        user.role === "organizer"
          ? PAGES + "organizer-dashboard.html#createOrgEvent"
          : PAGES + "organizer-register.html";
      add.textContent = "＋ Organize an event";
    }
  } catch {
    /* Guest navigation stays visible */
  }
})();
