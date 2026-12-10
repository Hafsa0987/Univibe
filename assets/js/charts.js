/* Dashboard charts (Chart.js), built from the data each dashboard already loads. */
(() => {
  if (typeof Chart === "undefined" || typeof window.api !== "function") return;
  const orig = window.api;
  window.api = function (action) {
    const p = orig.apply(this, arguments);
    p.then((r) => document.dispatchEvent(new CustomEvent("uv:api", { detail: { action, r } }))).catch(() => {});
    return p;
  };
  const PALETTE = ["#2563eb", "#7c3aed", "#0891b2", "#f59e0b", "#e11d48", "#16a34a", "#db2777", "#ea580c", "#0d9488", "#4f46e5", "#84cc16", "#64748b"];
  const charts = {};
  const textColor = () => (document.documentElement.dataset.theme === "dark" ? "#c7d4ea" : "#51627c");
  const gridColor = () => (document.documentElement.dataset.theme === "dark" ? "rgba(255,255,255,.08)" : "rgba(15,37,71,.07)");

  function host(titleA, titleB) {
    let p = document.getElementById("uvCharts");
    if (!p) {
      p = document.createElement("section");
      p.id = "uvCharts"; p.className = "panel charts-panel";
      p.innerHTML = `<div class="chart-grid"><div class="chart-box"><h3></h3><div class="chart-canvas"><canvas id="uvChartA"></canvas></div></div><div class="chart-box"><h3></h3><div class="chart-canvas"><canvas id="uvChartB"></canvas></div></div></div>`;
      const stats = document.querySelector(".stats-grid");
      (stats || document.querySelector(".dash-main")).after(p);
    }
    const h = p.querySelectorAll("h3"); h[0].textContent = titleA; h[1].textContent = titleB;
    return p;
  }
  function draw(id, cfg) {
    if (charts[id]) charts[id].destroy();
    const c = document.getElementById(id); if (!c) return;
    Chart.defaults.font.family = '"DM Sans", sans-serif'; Chart.defaults.color = textColor();
    charts[id] = new Chart(c, cfg);
  }
  // Bar chart: every bar gets its own colour, and the axis never drops below 10 so a single
  // registration shows as a small bar that grows as more students register (axis stretches only once data passes 10).
  const bar = (labels, data, label) => {
    const top = Math.max(0, ...data);
    const axisMax = Math.max(10, Math.ceil((top * 1.2) / 5) * 5);
    return { type: "bar", data: { labels, datasets: [{ label, data, backgroundColor: data.map((_, i) => PALETTE[i % PALETTE.length]), borderRadius: 8, maxBarThickness: 38 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, min: 0, max: axisMax, ticks: { precision: 0, stepSize: axisMax <= 10 ? 2 : undefined }, grid: { color: gridColor() } }, x: { grid: { display: false } } } } };
  };
  const donut = (labels, data) => ({ type: "doughnut", data: { labels, datasets: [{ data, backgroundColor: PALETTE, borderWidth: 0 }] }, options: { responsive: true, maintainAspectRatio: false, cutout: "66%", plugins: { legend: { position: "bottom", labels: { usePointStyle: true, boxWidth: 8 } } } } });
  const short = (t) => (t.length > 16 ? t.slice(0, 15) + "…" : t);
  const count = (arr, fn) => arr.reduce((m, x) => ((m[fn(x)] = (m[fn(x)] || 0) + 1), m), {});

  let last = null;
  document.addEventListener("uv:api", (ev) => {
    last = ev.detail;
    const { action, r } = ev.detail;
    if (action === "admin_dashboard" && r.events) {
      host("Registrations by event", "Events by category");
      const top = [...r.events].sort((a, b) => b.registrations - a.registrations).slice(0, 8);
      draw("uvChartA", bar(top.map((e) => short(e.title)), top.map((e) => +e.registrations), "Registrations"));
      const cats = count(r.events, (e) => e.category);
      draw("uvChartB", donut(Object.keys(cats), Object.values(cats)));
    }
    if (action === "organizer_dashboard" && r.events) {
      host("Registrations by event", "Event status");
      const list = r.events.slice(0, 8);
      draw("uvChartA", bar(list.map((e) => short(e.title)), list.map((e) => +e.registrations), "Registrations"));
      const st = count(r.events, (e) => (+e.is_cancelled ? "cancelled" : e.approval_status));
      draw("uvChartB", donut(Object.keys(st), Object.values(st)));
    }
    if (action === "student_dashboard" && r.registrations) {
      host("Events per month", "Your attendance");
      const m = count(r.registrations, (x) => new Date(x.event_date + "T00:00:00").toLocaleString("en", { month: "short", year: "2-digit" }));
      draw("uvChartA", bar(Object.keys(m), Object.values(m), "Events"));
      const today = new Date().toISOString().slice(0, 10);
      const att = r.registrations.filter((x) => +x.attendance === 1).length;
      const up = r.registrations.filter((x) => x.event_date >= today && !+x.is_cancelled).length;
      const missed = r.registrations.filter((x) => x.event_date < today && !+x.attendance).length;
      draw("uvChartB", donut(["Attended", "Upcoming", "Missed"], [att, up, missed]));
    }
  });
  document.addEventListener("uv:theme", () => { if (last) document.dispatchEvent(new CustomEvent("uv:api", { detail: last })); });
})();
