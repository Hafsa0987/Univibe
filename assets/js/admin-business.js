const bStats = document.getElementById("businessStats");
let businessData = {};
function bPKR(v) {
  return (
    "PKR " +
    Number(v || 0).toLocaleString("en-PK", { maximumFractionDigits: 0 })
  );
}
function tabBusiness(id) {
  document
    .querySelectorAll(".business-tabs button")
    .forEach((b) => b.classList.toggle("active", b.dataset.businessTab === id));
  document
    .querySelectorAll(".business-section")
    .forEach((s) => s.classList.toggle("active", s.id === id));
}
document
  .querySelectorAll(".business-tabs button")
  .forEach((b) =>
    b.addEventListener("click", () => tabBusiness(b.dataset.businessTab)),
  );
async function loadBusiness() {
  try {
    const r = await api("admin_business");
    businessData = r;
    bStats.innerHTML = [
      ["Students", r.stats.students],
      ["Organizers", r.stats.organizers],
      ["Events", r.stats.events],
      ["Registrations", r.stats.registrations],
      ["Platform revenue", bPKR(r.stats.revenue)],
      ["Pending events", r.stats.pending_events],
      ["Pending payments", r.stats.pending_payments],
    ]
      .map(
        ([k, v]) =>
          `<div class="stat-card"><span>${k}</span><strong>${v}</strong></div>`,
      )
      .join("");
    document.getElementById("pendingEvents").innerHTML = r.pending_events.length
      ? `<div class="table-wrap"><table class="business-table"><thead><tr><th>Event</th><th>Organizer</th><th>Package/payment</th><th>Date</th><th>Review</th></tr></thead><tbody>${r.pending_events.map((e) => `<tr><td><strong>${escapeHtml(e.title)}</strong><br>${escapeHtml(e.venue)}</td><td>${escapeHtml(e.organization_name)}<br>${escapeHtml(e.organizer_name)}</td><td>${e.promotion_status}</td><td>${formatDate(e.event_date)}</td><td><button class="btn btn-primary btn-sm" onclick="reviewBusinessEvent(${e.id},'approve')">Approve</button><button class="btn btn-soft btn-sm" onclick="reviewBusinessEvent(${e.id},'reject')">Reject</button></td></tr>`).join("")}</tbody></table></div>`
      : '<div class="empty">No event reviews pending.</div>';
    document.getElementById("payments").innerHTML = r.orders.length
      ? `<div class="table-wrap"><table class="business-table"><thead><tr><th>Organizer</th><th>Event</th><th>Package</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead><tbody>${r.orders.map((o) => `<tr><td>${escapeHtml(o.organizer_name)}<small>${escapeHtml(o.email)}</small></td><td>${escapeHtml(o.event_title || "—")}</td><td>${escapeHtml(o.package_name)}<small>${escapeHtml(o.payment_reference || "No reference submitted")}</small></td><td>${bPKR(o.amount)}</td><td><span class="status-pill ${o.payment_status}">${o.payment_status}</span></td><td>${o.payment_status === "pending" ? `<button class="btn btn-primary btn-sm" onclick="setBusinessPayment(${o.id},'paid')">Mark paid</button><button class="btn btn-soft btn-sm" onclick="setBusinessPayment(${o.id},'rejected')">Reject</button>` : "—"}</td></tr>`).join("")}</tbody></table></div>`
      : '<div class="empty">No campaign orders.</div>';
    document.getElementById("organizers").innerHTML = r.organizers.length
      ? `<div class="table-wrap"><table class="business-table"><thead><tr><th>Organization</th><th>Contact</th><th>Verified</th></tr></thead><tbody>${r.organizers.map((o) => `<tr><td>${escapeHtml(o.organization_name)}</td><td>${escapeHtml(o.full_name)}<br>${escapeHtml(o.email)}</td><td><span class="status-pill ${o.verified ? "approved" : "pending"}">${o.verified ? "Verified" : "Pending"}</span><button class="btn btn-soft btn-sm" onclick="verifyOrganizer(${o.id},${o.verified ? 0 : 1})">${o.verified ? "Unverify" : "Verify"}</button></td></tr>`).join("")}</tbody></table></div>`
      : '<div class="empty">No organizers yet.</div>';
    renderPackages(r.packages);
    await loadBusinessUsers();
  } catch (e) {
    bStats.innerHTML = `<div class="empty">${escapeHtml(e.message)}</div>`;
  }
}
function renderPackages(pkgs) {
  document.getElementById("packages").innerHTML =
    `<div class="package-management-intro"><div><h3>Promotion package editor</h3><p>Set clear package names, pricing and included benefits. Changes are saved to the platform.</p></div><span class="package-count">${pkgs.length} packages</span></div><div class="package-admin-grid">${pkgs.map((p) => `<article class="package-admin-card"><div class="package-admin-card-top"><span class="package-icon">✦</span><span class="package-admin-status ${p.active ? "is-active" : "is-off"}">${p.active ? "Active" : "Inactive"}</span></div><label class="package-field-label">Package name<input data-pid="${p.id}" data-field="name" value="${escapeHtml(p.name)}"></label><label class="package-field-label">Price (PKR)<input data-pid="${p.id}" data-field="price" type="number" min="0" value="${p.price}"></label><label class="package-field-label">Short description<input data-pid="${p.id}" data-field="description" value="${escapeHtml(p.description)}"></label><label class="package-field-label">Benefits<textarea data-pid="${p.id}" data-field="benefits" rows="3" placeholder="List package benefits">${escapeHtml(p.benefits)}</textarea><small>Separate benefits with semicolons.</small></label><label class="package-active-toggle"><input data-pid="${p.id}" data-field="active" type="checkbox" ${p.active ? "checked" : ""}> Available to organizers</label><button class="btn btn-primary package-save-btn" onclick="savePackage(${p.id})">Save changes</button></article>`).join("")}<article class="package-admin-card package-add-card"><div class="package-admin-card-top"><span class="package-icon">＋</span><span class="package-admin-status new-status">New</span></div><h3>Create a package</h3><p class="muted">Add a new promotion option to the organizer marketplace.</p><label class="package-field-label">Package name<input id="newPackageName" placeholder="e.g. Campus Spotlight"></label><label class="package-field-label">Price (PKR)<input id="newPackagePrice" type="number" min="0" placeholder="0"></label><label class="package-field-label">Short description<input id="newPackageDesc" placeholder="What this package is for"></label><label class="package-field-label">Benefits<textarea id="newPackageBenefits" rows="3" placeholder="Homepage feature; priority listing; ..."></textarea></label><button class="btn btn-primary package-save-btn" onclick="savePackage(0)">Add package</button></article></div>`;
}
async function savePackage(id) {
  let d;
  if (id) {
    const get = (f) =>
      document.querySelector(`[data-pid="${id}"][data-field="${f}"]`);
    d = {
      id,
      name: get("name").value,
      price: get("price").value,
      description: get("description").value,
      benefits: get("benefits").value,
      active: get("active").checked ? 1 : 0,
    };
  } else
    d = {
      name: document.getElementById("newPackageName").value,
      price: document.getElementById("newPackagePrice").value,
      description: document.getElementById("newPackageDesc").value,
      benefits: document.getElementById("newPackageBenefits").value,
      active: 1,
    };
  try {
    await api("admin_save_package", d);
    alert("Package saved.");
    loadBusiness();
  } catch (e) {
    alert(e.message);
  }
}
async function reviewBusinessEvent(id, decision) {
  try {
    await api("admin_review_event", { event_id: id, decision });
    loadBusiness();
  } catch (e) {
    alert(e.message);
  }
}
async function setBusinessPayment(id, status) {
  try {
    await api("admin_payment_status", { order_id: id, status });
    loadBusiness();
  } catch (e) {
    alert(e.message);
  }
}
async function loadBusinessUsers() {
  try {
    const r = await api("admin_users");
    document.getElementById("users").innerHTML =
      `<div class="table-wrap"><table class="business-table"><thead><tr><th>User</th><th>Role</th><th>Created</th><th>Account</th><th>Action</th></tr></thead><tbody>${r.users.map((u) => `<tr><td>${escapeHtml(u.full_name)}<br><small>${escapeHtml(u.email)}</small></td><td>${u.role}</td><td>${formatDate(u.created_at.slice(0, 10))}</td><td>${u.is_suspended ? "Suspended" : "Active"}</td><td>${u.role === "admin" ? "—" : `<button class="btn btn-soft btn-sm" onclick="updateBusinessUser(${u.id},'${u.is_suspended ? "activate" : "suspend"}')">${u.is_suspended ? "Activate" : "Suspend"}</button>`}</td></tr>`).join("")}</tbody></table></div>`;
  } catch (e) {}
}
async function updateBusinessUser(id, action) {
  try {
    await api("admin_update_user", { id, action });
    loadBusiness();
  } catch (e) {
    alert(e.message);
  }
}
loadBusiness();


async function verifyOrganizer(userId, verified) {
  try {
    await api("admin_verify_organizer", { user_id: userId, verified });
    loadBusiness();
  } catch (e) {
    alert(e.message);
  }
}

const payInstructionsForm = document.getElementById("paymentInstructionsForm");
if (payInstructionsForm)
  payInstructionsForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await api("admin_save_payment_instructions", {
        instructions: e.target.elements.instructions.value,
      });
      alert("Payment instructions saved.");
    } catch (err) {
      alert(err.message);
    }
  });
