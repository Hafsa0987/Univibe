const orgAlert = document.getElementById("orgAlert"),
  packageWrap = document.getElementById("packageCards"),
  orgForm = document.getElementById("orgEventForm");
let selectedPack = null;
const imageUrlInput = orgForm.querySelector('[name="image_url"]');
if (imageUrlInput) {
  const posterField = imageUrlInput.closest("label");
  posterField.className = "poster-upload-field";
  posterField.replaceChildren(
    document.createTextNode("Event poster (optional)"),
  );
  const posterInput = document.createElement("input");
  posterInput.type = "file";
  posterInput.name = "poster";
  posterInput.accept = "image/jpeg,image/png,image/webp";
  const posterNote = document.createElement("small");
  posterNote.textContent = "JPEG, PNG or WebP. Maximum file size: 5 MB.";
  posterField.append(posterInput, posterNote);
  posterInput.addEventListener("change", () => {
    const file = posterInput.files[0];
    if (file && file.size > 5 * 1024 * 1024) {
      posterInput.value = "";
      showAlert(orgAlert, "Poster must be 5 MB or smaller.", "error");
    }
  });
}
function fmtPKR(n) {
  return (
    "PKR " + Number(n).toLocaleString("en-PK", { maximumFractionDigits: 0 })
  );
}
function choosePackage(id) {
  selectedPack = id;
  document.getElementById("selectedPackage").value = id;
  document
    .querySelectorAll(".package-card")
    .forEach((c) => c.classList.toggle("chosen", c.dataset.id === String(id)));
}
let orgEventsCache = [];
let editingId = null;
const todayStr = () => new Date().toISOString().slice(0, 10);
function orgEventRow(e) {
  const cancelled = Number(e.is_cancelled) === 1;
  const status = cancelled ? "cancelled" : e.approval_status;
  const regs = Number(e.registrations);
  const past = e.event_date < todayStr();
  let actions = "";
  if (!cancelled) {
    if (!past)
      actions += `<button type="button" class="btn btn-soft btn-sm" onclick="editOrgEvent(${e.id})">Edit</button>`;
    actions +=
      regs > 0
        ? `<button type="button" class="btn btn-danger btn-sm" onclick="cancelOrgEvent(${e.id})">Cancel event</button>`
        : `<button type="button" class="btn btn-danger btn-sm" onclick="deleteOrgEvent(${e.id})">Delete</button>`;
  }
  const note = cancelled
    ? `<small class="org-row-note">Cancelled${e.cancel_reason ? ": " + escapeHtml(e.cancel_reason) : ""}</small>`
    : e.approval_status === "pending"
      ? '<small class="org-row-note">Waiting for admin review. Students can see it once approved.</small>'
      : "";
  return `<article class="org-list-row${editingId === Number(e.id) ? " is-editing" : ""}"><div><strong>${escapeHtml(e.title)}</strong><small>${formatDate(e.event_date)} · ${escapeHtml(e.venue)} · ${regs} registration${regs === 1 ? "" : "s"}</small>${note}</div><span class="status-pill ${status}">${status}</span><div class="org-row-actions">${actions}</div></article>`;
}
function setEditMode(on) {
  const packagesHeading = orgForm.querySelector("h3");
  packageWrap.classList.toggle("is-hidden", on);
  if (packagesHeading) packagesHeading.classList.toggle("is-hidden", on);
  const submitBtn = orgForm.querySelector("button.btn-primary");
  if (submitBtn)
    submitBtn.textContent = on
      ? "Save changes and resubmit"
      : "Submit event & package";
  let banner = document.getElementById("orgEditBanner");
  if (on) {
    if (!banner) {
      banner = document.createElement("div");
      banner.id = "orgEditBanner";
      banner.className = "org-edit-banner";
      orgForm.prepend(banner);
    }
    const ev = orgEventsCache.find((x) => Number(x.id) === editingId);
    banner.innerHTML = `<div><strong>Editing: ${escapeHtml(ev ? ev.title : "event")}</strong><small>After you save, the event returns to "pending approval" until an admin reviews it.</small></div><button type="button" class="btn btn-soft btn-sm" id="orgEditDiscard">Discard changes</button>`;
    document.getElementById("orgEditDiscard").onclick = () => exitEditMode();
  } else if (banner) banner.remove();
  document.querySelector("#createOrgEvent h2").textContent = on
    ? "Edit your event"
    : "Create an event";
}
function exitEditMode() {
  editingId = null;
  orgForm.reset();
  setEditMode(false);
  document.getElementById("orgEventsList").innerHTML = orgEventsCache.length
    ? orgEventsCache.map(orgEventRow).join("")
    : "";
}
function editOrgEvent(id) {
  const ev = orgEventsCache.find((x) => Number(x.id) === Number(id));
  if (!ev) return;
  editingId = Number(ev.id);
  [
    "title",
    "category",
    "event_date",
    "registration_deadline",
    "start_time",
    "end_time",
    "venue",
    "university",
    "capacity",
    "description",
  ].forEach((k) => {
    const field = orgForm.elements[k];
    if (field) field.value = ev[k] ?? "";
  });
  setEditMode(true);
  document.getElementById("orgEventsList").innerHTML = orgEventsCache
    .map(orgEventRow)
    .join("");
  document
    .getElementById("createOrgEvent")
    .scrollIntoView({ behavior: "smooth" });
}
async function deleteOrgEvent(id) {
  if (!confirm("Delete this event permanently? This can't be undone.")) return;
  try {
    const r = await api("organizer_delete_event", { id });
    showAlert(orgAlert, r.message);
    if (editingId === Number(id)) exitEditMode();
    loadOrganizer();
  } catch (e) {
    showAlert(orgAlert, e.message, "error");
  }
}
async function cancelOrgEvent(id) {
  const reason = prompt(
    "Cancel this event? Registered students will be notified.\n\nOptional reason to include in the notification:",
    "",
  );
  if (reason === null) return;
  try {
    const r = await api("organizer_cancel_event", { id, reason });
    showAlert(orgAlert, r.message);
    if (editingId === Number(id)) exitEditMode();
    loadOrganizer();
  } catch (e) {
    showAlert(orgAlert, e.message, "error");
  }
}
async function loadOrganizer() {
  try {
    const r = await api("organizer_dashboard");
    document.getElementById("orgName").textContent =
      r.profile?.organization_name || "Organizer";
    const st = r.stats;
    document.getElementById("orgStats").innerHTML = [
      ["Events", st.events],
      ["Registrations", st.registrations],
      ["Event views", st.views],
      ["Awaiting approval", st.pending],
      ["Campaign spend", fmtPKR(st.paid)],
    ]
      .map(
        ([a, b]) =>
          `<div class="stat-card"><span>${a}</span><strong>${b}</strong></div>`,
      )
      .join("");
    packageWrap.innerHTML = r.packages
      .map(
        (p) =>
          `<button type="button" class="package-card" data-id="${p.id}" onclick="choosePackage(${p.id})"><strong>${escapeHtml(p.name)}</strong><b>${fmtPKR(p.price)}</b><small>${escapeHtml(p.description)}</small><ul>${escapeHtml(
            p.benefits,
          )
            .split(";")
            .map((x) => `<li>${x.trim()}</li>`)
            .join("")}</ul></button>`,
      )
      .join("");
    if (r.packages.length) choosePackage(r.packages[0].id);
    orgEventsCache = r.events;
    document.getElementById("orgEventsList").innerHTML = r.events.length
      ? r.events.map(orgEventRow).join("")
      : '<div class="empty">You have not created any events yet.</div>';
    document.getElementById("orgPaymentInstructions").innerHTML =
      r.payment_instructions
        ? `<div class="dashboard-tip"><strong>Payment instructions</strong><p>${escapeHtml(r.payment_instructions).replace(/\n/g, "<br>")}</p></div>`
        : '<p class="muted">Payment instructions will appear here when the administrator configures them.</p>';
    document.getElementById("orgOrdersList").innerHTML = r.orders.length
      ? r.orders
          .map(
            (o) =>
              `<article class="org-list-row"><div><strong>${escapeHtml(o.package_name)}</strong><small>Order #${o.id} · ${fmtPKR(o.amount)}${o.payment_reference ? " · Ref: " + escapeHtml(o.payment_reference) : ""}</small></div><span class="status-pill ${o.payment_status}">${o.payment_status}</span>${o.payment_status === "pending" ? `<form class="payment-ref-form" onsubmit="submitOrgPaymentRef(event,${o.id})"><input name="reference" placeholder="Bank transfer reference / transaction ID" required><button class="btn btn-soft btn-sm">Submit reference</button></form>` : ""}</article>`,
          )
          .join("")
      : '<div class="empty">No package orders yet.</div>';
    document.getElementById("orgAttendeesList").innerHTML = r.attendees.length
      ? `<div class="table-wrap"><table class="business-table"><thead><tr><th>Student</th><th>Email</th><th>Event</th><th>Registered</th></tr></thead><tbody>${r.attendees.map((a) => `<tr><td>${escapeHtml(a.full_name)}</td><td>${escapeHtml(a.email)}</td><td>${escapeHtml(a.event_title)}</td><td>${formatDate(a.registered_at.slice(0, 10))}</td></tr>`).join("")}</tbody></table></div>`
      : '<div class="empty">No registrations yet.</div>';
  } catch (e) {
    if (e.message.includes("Organizer account"))
      location.href = PAGES + "login.html";
    else showAlert(orgAlert, e.message, "error");
  }
}
orgForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const d = Object.fromEntries(new FormData(orgForm));
  if (editingId) {
    try {
      d.id = editingId;
      const r = await api("organizer_update_event", d);
      showAlert(orgAlert, r.message);
      exitEditMode();
      await loadOrganizer();
      document
        .getElementById("orgEvents")
        .scrollIntoView({ behavior: "smooth" });
    } catch (err) {
      showAlert(orgAlert, err.message, "error");
    }
    return;
  }
  if (!selectedPack) {
    showAlert(orgAlert, "Select a package first.", "error");
    return;
  }
  try {
    const r = await api("organizer_create_event", d);
    showAlert(orgAlert, r.message);
    orgForm.reset();
    await loadOrganizer();
  } catch (err) {
    showAlert(orgAlert, err.message, "error");
  }
});
document.getElementById("orgLogout").addEventListener("click", async () => {
  await api("logout");
  location.href = ROOT + "index.html";
});
loadOrganizer();

async function submitOrgPaymentRef(event, orderId) {
  event.preventDefault();
  const reference = event.target.elements.reference.value;
  try {
    const r = await api("organizer_payment_reference", {
      order_id: orderId,
      reference,
    });
    showAlert(orgAlert, r.message);
    loadOrganizer();
  } catch (e) {
    showAlert(orgAlert, e.message, "error");
  }
}
