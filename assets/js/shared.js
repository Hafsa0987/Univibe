// Resolve the site root from this script's own URL (assets/js/shared.js -> ../../)
// so the same code works from index.html and from pages/*.html.
const ROOT = new URL("../../", document.currentScript.src).href;
const PAGES = ROOT + "pages/";
const API = ROOT + "backend/api.php";
// DB stores image paths like "assets/images/x.jpg" relative to the site root.
function resolveAsset(value) {
  const v = String(value || "");
  return /^assets\//.test(v) ? ROOT + v : v;
}
async function api(action, data = {}) {
  const isFormData = data instanceof FormData;
  const hasFile =
    !isFormData && Object.values(data).some((value) => value instanceof File);
  const bodyData = isFormData ? data : hasFile ? new FormData() : null;
  if (hasFile)
    Object.entries(data).forEach(([key, value]) => bodyData.append(key, value));
  const response = await fetch(`${API}?action=${encodeURIComponent(action)}`, {
    method: "POST",
    headers:
      isFormData || hasFile ? {} : { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: isFormData || hasFile ? bodyData : JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok || result.success === false)
    throw new Error(result.message || "Something went wrong.");
  return result;
}
function showAlert(element, message, type = "success") {
  if (!element) return;
  element.textContent = message;
  element.className = `alert show ${type}`;
}
// Shows a success message that stays on screen until the user chooses to continue.
function showSuccessContinue(element, message, label, url) {
  if (!element) return;
  element.className = "alert show success success-persist";
  element.textContent = "";
  const text = document.createElement("p");
  text.textContent = message;
  const link = document.createElement("a");
  link.className = "btn btn-primary btn-sm";
  link.href = url;
  link.textContent = label;
  element.append(text, link);
  element.scrollIntoView({ behavior: "smooth", block: "center" });
}
function formatDate(date) {
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
function safeImageUrl(value, fallback = "assets/images/event-01.jpg") {
  return resolveAsset(safeImageUrlRaw(value, fallback));
}
function safeImageUrlRaw(value, fallback) {
  const v = String(value || "").trim();
  return /^(https?:\/\/|assets\/|\.\/|\.\.\/)/i.test(v) &&
    !/^javascript:/i.test(v)
    ? v
    : fallback;
}
function eventCard(event) {
  const img = escapeHtml(safeImageUrl(event.image_url));
  return `<article class="event-card"><div class="event-media"><img src="${img}" onerror="this.onerror=null;this.src='${ROOT}assets/images/event-01.jpg'" alt="${escapeHtml(event.title)}">${window.UV ? UV.saveBtn(event.id) : ""}<span class="cd-chip" data-countdown="${event.event_date}|${String(event.start_time || "00:00").slice(0, 5)}"></span></div><div class="event-body"><span class="tag">${escapeHtml(event.category)}</span><h3>${escapeHtml(event.title)}</h3><div class="meta"><span>◷ ${formatDate(event.event_date)} · ${event.start_time.slice(0, 5)}</span><span>⌖ ${escapeHtml(event.venue)}${event.university ? ", " + escapeHtml(event.university) : ""}</span></div><div class="event-bottom"><span class="seats">${event.seats_left} seats left</span><a class="btn btn-soft btn-sm" href="${PAGES}event-details.html?id=${event.id}">View details →</a></div></div></article>`;
}
function escapeHtml(value = "") {
  return String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}

async function initGoogleSignIn({ formId, alertId, allowSignup = false }) {
  const form = document.getElementById(formId);
  if (!form) return;
  const separator = document.createElement("div");
  separator.className = "auth-divider";
  separator.textContent = "or continue with";
  const mount = document.createElement("div");
  mount.className = "google-signin";
  const status = document.createElement("span");
  status.className = "google-signin-status";
  status.setAttribute("role", "status");
  status.hidden = true;
  form.before(separator, mount, status);
  try {
    const config = await api("auth_config");
    if (!window.google?.accounts?.id) {
      await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://accounts.google.com/gsi/client";
        script.async = true;
        script.defer = true;
        script.onload = resolve;
        script.onerror = reject;
        document.head.append(script);
      });
    }
    window.google.accounts.id.initialize({
      client_id: config.client_id,
      nonce: config.nonce,
      callback: async ({ credential }) => {
        status.hidden = false;
        status.textContent = "Signing in…";
        try {
          const result = await api("google_auth", {
            credential,
            allow_signup: allowSignup,
          });
          redirectAfterAuth(result.user, alertId);
        } catch (error) {
          status.hidden = true;
          showAlert(document.getElementById(alertId), error.message, "error");
        }
      },
    });
    const formWidth = Math.floor(form.getBoundingClientRect().width);
    const buttonWidth = Math.min(320, Math.max(200, formWidth - 20));
    window.google.accounts.id.renderButton(mount, {
      theme: "outline",
      size: "large",
      text: "continue_with",
      shape: "rectangular",
      logo_alignment: "center",
      width: String(buttonWidth),
    });
  } catch (error) {
    status.hidden = false;
    status.textContent =
      "Google sign-in could not be loaded. Use your email and password instead.";
  }
}

function redirectAfterAuth(user, alertId) {
  const requestedRole = new URLSearchParams(location.search).get("role");
  if (requestedRole === "organizer" && user.role !== "organizer") {
    showAlert(
      document.getElementById(alertId),
      "This is not an organizer account. Please use Student Login or register as an organizer.",
      "error",
    );
    return;
  }
  if (
    requestedRole === "student" &&
    user.role !== "student" &&
    user.role !== "admin"
  ) {
    showAlert(
      document.getElementById(alertId),
      "This is not a student account. Please use Organizer Login if you are an organizer.",
      "error",
    );
    return;
  }
  const next = new URLSearchParams(location.search).get("next");
  const allowed = next && /^(event-details\.html\?id=\d+)$/.test(next);
  showAlert(document.getElementById(alertId), "Login successful. Redirecting…");
  location.href =
    user.role === "admin"
      ? PAGES + "admin-dashboard.html"
      : user.role === "organizer"
        ? PAGES + "organizer-dashboard.html"
        : allowed
          ? next
          : PAGES + "student-dashboard.html";
}

// Highlight the current page in the navbar (same behaviour on every page).
(() => {
  const mark = () => {
    const alias = { "event-details.html": "events.html" };
    let page = location.pathname.split("/").pop() || "index.html";
    page = alias[page] || page;
    document.querySelectorAll(".topbar .nav-links a").forEach((a) => {
      const target = (a.getAttribute("href") || "")
        .split("/")
        .pop()
        .split(/[?#]/)[0];
      a.classList.toggle("active", target === page);
    });
  };
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", mark);
  else mark();
})();
