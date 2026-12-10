const pf = document.getElementById("profileForm"),
  pa = document.getElementById("profileAlert"),
  pwForm = document.getElementById("passwordForm"),
  pwAlert = document.getElementById("passwordAlert");
const $ = (id) => document.getElementById(id);
const roleLabel = { student: "Student", organizer: "Organizer", admin: "Administrator" };
const dashFor = { student: "student-dashboard.html", organizer: "organizer-dashboard.html", admin: "admin-dashboard.html" };
let current = null;

const initials = (n) =>
  String(n || "U").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "U";
const since = (d) => {
  const t = new Date(String(d || "").replace(" ", "T"));
  return isNaN(t) ? "—" : t.toLocaleDateString(undefined, { month: "long", year: "numeric" });
};

function paint(u) {
  current = u;
  $("heroAvatar").textContent = initials(u.full_name);
  $("heroName").textContent = u.full_name;
  $("heroEmail").textContent = u.email;
  $("heroRole").textContent = roleLabel[u.role] || u.role;
  $("heroSince").textContent = "Member since " + since(u.created_at);
  $("dlRole").textContent = roleLabel[u.role] || u.role;
  $("dlSince").textContent = since(u.created_at);
  pf.elements.full_name.value = u.full_name || "";
  pf.elements.university_id.value = u.university_id || "";
  pf.elements.phone.value = u.phone || "";
  pf.elements.email.value = u.email || "";
  // University ID only applies to students.
  $("uniField").hidden = u.role !== "student";
  const dash = PAGES + (dashFor[u.role] || dashFor.student);
  $("navDash").href = dash;
  $("crumbDash").href = dash;
}

(async () => {
  try {
    paint((await api("profile")).user);
  } catch (e) {
    if (e.message.toLowerCase().includes("log in")) location.href = PAGES + "login.html";
    else showAlert(pa, e.message, "error");
  }
})();

$("resetBtn").onclick = () => {
  if (current) paint(current);
  pa.className = "alert";
};

pf.onsubmit = async (e) => {
  e.preventDefault();
  const d = Object.fromEntries(new FormData(pf).entries());
  if (!String(d.full_name || "").trim()) return showAlert(pa, "Please enter your full name.", "error");
  const btn = $("saveBtn");
  btn.disabled = true;
  try {
    await api("update_profile", d);
    paint({ ...current, full_name: d.full_name.trim(), university_id: d.university_id, phone: d.phone });
    showAlert(pa, "Your profile has been updated.");
    pa.scrollIntoView({ behavior: "smooth", block: "nearest" });
  } catch (err) {
    showAlert(pa, err.message, "error");
  } finally {
    btn.disabled = false;
  }
};

pwForm.onsubmit = async (e) => {
  e.preventDefault();
  const f = new FormData(pwForm);
  if (String(f.get("new_password")).length < 8) return showAlert(pwAlert, "New password must be at least 8 characters.", "error");
  if (f.get("new_password") !== f.get("confirm")) return showAlert(pwAlert, "The new passwords do not match.", "error");
  const btn = pwForm.querySelector("button[type=submit]");
  btn.disabled = true;
  try {
    const r = await api("change_password", { current_password: f.get("current_password"), new_password: f.get("new_password") });
    pwForm.reset();
    showAlert(pwAlert, r.message || "Password updated successfully.");
  } catch (err) {
    showAlert(pwAlert, err.message, "error");
  } finally {
    btn.disabled = false;
  }
};
