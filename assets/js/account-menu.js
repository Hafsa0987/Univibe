/* Account dropdown: avatar + name, with My profile / Dashboard / Logout.
   Mounts into every [data-account-menu] slot. On public pages it also replaces
   the Login / Sign up buttons once the visitor is signed in. */
(function () {
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const initials = (n) => String(n || "U").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "U";
  const roleLabel = { student: "Student", organizer: "Organizer", admin: "Administrator" };
  const dashFor = { student: "student-dashboard.html", organizer: "organizer-dashboard.html", admin: "admin-dashboard.html" };
  const icon = {
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/></svg>',
    grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
    out: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></svg>',
    chev: '<svg class="uv-acct-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
  };
  let uid = 0;

  function build(user) {
    const id = "uvAcct" + ++uid;
    const wrap = document.createElement("div");
    wrap.className = "uv-acct";
    wrap.innerHTML = `
      <button type="button" class="uv-acct-btn" aria-haspopup="menu" aria-expanded="false" aria-controls="${id}">
        <span class="uv-acct-av">${esc(initials(user.full_name))}</span>
        <span class="uv-acct-name">${esc(user.full_name)}</span>${icon.chev}
      </button>
      <div class="uv-acct-menu" id="${id}" role="menu" hidden>
        <div class="uv-acct-head">
          <span class="uv-acct-av uv-acct-av-lg">${esc(initials(user.full_name))}</span>
          <div><strong>${esc(user.full_name)}</strong><small>${esc(user.email)}</small>
          <em>${esc(roleLabel[user.role] || user.role)}</em></div>
        </div>
        <a role="menuitem" href="${PAGES}profile.html">${icon.user}<span>My profile</span></a>
        <a role="menuitem" href="${PAGES}${dashFor[user.role] || "student-dashboard.html"}">${icon.grid}<span>Dashboard</span></a>
        <div class="uv-acct-sep" role="separator"></div>
        <button type="button" role="menuitem" class="uv-acct-out">${icon.out}<span>Log out</span></button>
      </div>`;
    const btn = wrap.querySelector(".uv-acct-btn"), menu = wrap.querySelector(".uv-acct-menu");
    const close = () => { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); };
    const open = () => {
      document.querySelectorAll(".uv-acct-menu").forEach((m) => { if (m !== menu) { m.hidden = true; m.parentNode.querySelector(".uv-acct-btn").setAttribute("aria-expanded", "false"); } });
      menu.hidden = false; btn.setAttribute("aria-expanded", "true");
    };
    btn.addEventListener("click", (e) => { e.stopPropagation(); menu.hidden ? open() : close(); });
    document.addEventListener("click", (e) => { if (!wrap.contains(e.target)) close(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") { close(); btn.focus(); } });
    wrap.querySelector(".uv-acct-out").addEventListener("click", async () => {
      try { await api("logout"); } catch (e) {}
      try { sessionStorage.clear(); } catch (e) {}
      location.href = ROOT + "index.html";
    });
    return wrap;
  }

  async function init() {
    const slots = [...document.querySelectorAll("[data-account-menu]")];
    const publicBars = [...document.querySelectorAll(".nav-actions")].filter((n) => n.querySelector('a[href$="login.html"]') && !n.querySelector("[data-account-menu]"));
    if (!slots.length && !publicBars.length) return;
    let user;
    try { user = (await api("profile")).user; } catch (e) {
      if (slots.length && /log in/i.test(e.message || "")) return; // pages guard themselves
      return;
    }
    if (!user) return;
    slots.forEach((s) => { s.replaceChildren(build(user)); });
    publicBars.forEach((bar) => { bar.replaceChildren(build(user)); });
    window.UV_USER = user;
    document.dispatchEvent(new CustomEvent("uv:user", { detail: user }));
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
