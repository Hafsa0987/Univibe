const alertBox = document.getElementById("adminAlert"),
  form = document.getElementById("eventForm");
let eventsCache = [];
function statCards(s) {
  document.getElementById("adminStats").innerHTML = [
    ["Total events", s.events],
    ["Registrations", s.registrations],
    ["Attendance", s.attendance],
    ["Seats remaining", s.seats_left],
  ]
    .map(
      (x) =>
        `<div class="stat-card"><span>${x[0]}</span><strong>${x[1]}</strong></div>`,
    )
    .join("");
}
async function loadAdmin() {
  try {
    const r = await api("admin_dashboard");
    eventsCache = r.events;
    statCards(r.stats);
    document.getElementById("adminEvents").innerHTML =
      r.events
        .map(
          (e) =>
            `<div class="admin-event"><img src="${resolveAsset(e.image_url || "assets/images/slideshow-01.jpg")}" onerror="this.onerror=null;this.src='${ROOT}assets/images/slideshow-01.jpg'" alt=""><div><h3>${escapeHtml(e.title)}</h3><p>${formatDate(e.event_date)} · ${e.registrations} registered · ${e.seats_left} seats left</p></div><div class="actions"><button class="btn btn-soft btn-sm" onclick="editEvent(${e.id})">Edit</button><button class="btn btn-danger btn-sm" onclick="deleteEvent(${e.id})">Delete</button></div></div>`,
        )
        .join("") ||
      '<div class="empty">No events yet. Create your first event.</div>';
    document.getElementById("registrationsTableContent").innerHTML =
      `<table><thead><tr><th>Student</th><th>Event</th><th>Registered</th><th>Attendance</th></tr></thead><tbody>${r.registrations_list.map((x) => `<tr><td>${escapeHtml(x.full_name)}<br>${escapeHtml(x.email)}</td><td>${escapeHtml(x.title)}</td><td>${formatDate(x.registered_at.slice(0, 10))}</td><td><button class="btn ${x.attendance ? "btn-soft" : "btn-outline"} btn-sm" onclick="toggleAttendance(${x.id},${x.attendance ? 0 : 1})">${x.attendance ? "Present ✓" : "Mark present"}</button></td></tr>`).join("")}</tbody></table>` ||
      '<p class="muted">No registrations yet.</p>';
    document.getElementById("eventSuggestions").innerHTML =
      (r.suggestions || [])
        .map(
          (x) =>
            `<div class="suggestion-row"><div><strong>${escapeHtml(x.title)}</strong><p>${escapeHtml(x.category)} · ${formatDate(x.event_date)} · ${escapeHtml(x.venue)} · Suggested by ${escapeHtml(x.full_name)}</p><small>${escapeHtml(x.description)}</small></div><div class="actions"><button class="btn btn-primary btn-sm" onclick="reviewSuggestion(${x.id},'approve')">Approve</button><button class="btn btn-danger btn-sm" onclick="reviewSuggestion(${x.id},'reject')">Reject</button></div></div>`,
        )
        .join("") || '<p class="muted">No pending suggestions.</p>';
  } catch (e) {
    if (e.message.toLowerCase().includes("log in"))
      location.href = PAGES + "login.html";
    else showAlert(alertBox, e.message, "error");
  }
}
window.editEvent = (id) => {
  const e = eventsCache.find((x) => x.id == id);
  if (!e) return;
  Object.keys(e).forEach((k) => {
    const input = form.elements[k];
    if (input) input.value = e[k] ?? "";
  });
  document.getElementById("eventFormTitle").textContent = "Update event";
  form.scrollIntoView({ behavior: "smooth" });
};
window.deleteEvent = async (id) => {
  if (!confirm("Delete this event and its registrations?")) return;
  try {
    await api("delete_event", { id });
    showAlert(alertBox, "Event deleted.");
    loadAdmin();
  } catch (e) {
    showAlert(alertBox, e.message, "error");
  }
};
window.reviewSuggestion = async (id, decision) => {
  try {
    await api("review_suggestion", { id, decision });
    showAlert(
      alertBox,
      decision === "approve"
        ? "Suggestion approved and published as an event."
        : "Suggestion rejected.",
    );
    loadAdmin();
  } catch (e) {
    showAlert(alertBox, e.message, "error");
  }
};
window.toggleAttendance = async (id, value) => {
  try {
    await api("attendance", { registration_id: id, attendance: value });
    loadAdmin();
  } catch (e) {
    showAlert(alertBox, e.message, "error");
  }
};
form.onsubmit = async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(form).entries());
  data.capacity = Number(data.capacity);
  try {
    await api("save_event", data);
    showAlert(alertBox, "Event saved successfully.");
    form.reset();
    form.elements.id.value = "";
    document.getElementById("eventFormTitle").textContent = "Create an event";
    loadAdmin();
  } catch (err) {
    showAlert(alertBox, err.message, "error");
  }
};
document.getElementById("resetEventForm").onclick = () => {
  form.reset();
  form.elements.id.value = "";
  document.getElementById("eventFormTitle").textContent = "Create an event";
};
document.getElementById("announcementForm").onsubmit = async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  try {
    await api("announcement", {
      title: f.get("title"),
      message: f.get("message"),
    });
    showAlert(alertBox, "Announcement published.");
    e.target.reset();
    loadAdmin();
  } catch (err) {
    showAlert(alertBox, err.message, "error");
  }
};
document.getElementById("exportBtn").onclick = () => {
  location.href = `${API}?action=export_csv`;
};

document.getElementById("adminLogout").onclick = async () => {
  await api("logout");
  location.href = ROOT + "index.html";
};
loadAdmin();
