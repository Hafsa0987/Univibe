async function loadStudent() {
  try {
    const r = await api("student_dashboard");
    window.__stu = r;
    document.getElementById("studentWelcome").textContent =
      `Welcome, ${r.user.full_name}. Here's what's happening with your events.`;
    document.getElementById("sideUserName").textContent = r.user.full_name;
    document.getElementById("studentStats").innerHTML = [
      ["Registered events", r.stats.registered],
      ["Attended", r.stats.attended],
      ["Upcoming", r.stats.upcoming],
      ["Announcements", r.stats.announcements],
    ]
      .map(
        (x) =>
          `<div class="stat-card"><span>${x[0]}</span><strong>${x[1]}</strong></div>`,
      )
      .join("");
    document.getElementById("myRegistrationsList").innerHTML =
      r.registrations
        .map(
          (x) =>
            `<div class="registration-row"><div><h3>${escapeHtml(x.title)}</h3><p>${formatDate(x.event_date)} · ${escapeHtml(x.venue)}</p></div><span class="tag${Number(x.is_cancelled) ? " tag-cancelled" : ""}">${Number(x.is_cancelled) ? "Cancelled" : x.attendance ? "Attended" : "Registered"}</span>${Number(x.is_cancelled) ? "" : `<button type="button" class="btn btn-soft btn-sm" data-ticket="${x.id}">Ticket</button>`}</div>`,
        )
        .join("") ||
      '<div class="empty">You have not registered for an event yet. <a href="' + PAGES + 'events.html">Explore events</a>.</div>';
    document.getElementById("studentNotifications").innerHTML = r.notifications
      ?.length
      ? r.notifications
          .map(
            (x) =>
              `<div class="announcement-row"><div><h3>Notification</h3><p>${escapeHtml(x.message)}</p></div></div>`,
          )
          .join("")
      : '<p class="muted">No recent notifications.</p>';
    document.getElementById("studentAnnouncements").innerHTML =
      r.announcements
        .map(
          (x) =>
            `<div class="announcement-row"><div><h3>${escapeHtml(x.title)}</h3><p>${escapeHtml(x.message)}</p></div></div>`,
        )
        .join("") || '<p class="muted">No announcements yet.</p>';
  } catch (e) {
    if (e.message.toLowerCase().includes("log in"))
      location.href = PAGES + "login.html";
    else showAlert(document.getElementById("studentAlert"), e.message, "error");
  }
}
document.getElementById("logoutBtn").onclick = async () => {
  await api("logout");
  location.href = ROOT + "index.html";
};

document.getElementById("suggestEventForm").onsubmit = async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target).entries());
  try {
    const r = await api("suggest_event", data);
    showAlert(document.getElementById("studentAlert"), r.message);
    e.target.reset();
  } catch (err) {
    showAlert(document.getElementById("studentAlert"), err.message, "error");
  }
};
loadStudent();

document.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-ticket]");
  if (!b || !window.__stu) return;
  const x = window.__stu.registrations.find((q) => Number(q.id) === Number(b.dataset.ticket));
  if (!x) return;
  UV.showTicket({ eventId: x.id, title: x.title, date: x.event_date, time: x.start_time, venue: x.venue, university: x.university, name: window.__stu.user.full_name, uid: window.__stu.user.university_id });
});
// Saved events panel (stored in this browser)
async function renderSavedEvents() {
  const host = document.getElementById("savedEventsList");
  if (!host) return;
  const ids = UV.saved();
  if (!ids.length) { host.innerHTML = '<div class="empty">No saved events yet. Tap the heart on any event to save it here.</div>'; return; }
  try {
    const r = await api("events");
    const list = r.events.filter((e) => ids.includes(Number(e.id)));
    host.innerHTML = list.length
      ? list.map((e) => `<div class="registration-row"><div><h3>${escapeHtml(e.title)}</h3><p>${formatDate(e.event_date)} · ${escapeHtml(e.venue)} · <span data-countdown="${e.event_date}|${String(e.start_time).slice(0, 5)}"></span></p></div><a class="btn btn-soft btn-sm" href="${PAGES}event-details.html?id=${e.id}">View</a></div>`).join("")
      : '<div class="empty">Your saved events are no longer available.</div>';
  } catch (e) { host.innerHTML = '<div class="empty">Could not load saved events.</div>'; }
}
document.addEventListener("DOMContentLoaded", renderSavedEvents);
document.addEventListener("uv:saved", renderSavedEvents);
