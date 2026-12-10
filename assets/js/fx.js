/* UniVibe FX: toasts, scroll reveal, count-up, tilt, countdown, saved events, dark mode, parallax */
(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const UV = (window.UV = window.UV || {});

  /* ---------- theme ---------- */
  const THEME_KEY = "uv_theme";
  const applyTheme = (t) => {
    document.documentElement.dataset.theme = t;
    const b = document.getElementById("uvThemeBtn");
    if (b) {
      b.innerHTML = t === "dark" ? ICON.sun : ICON.moon;
      b.setAttribute(
        "aria-label",
        t === "dark" ? "Switch to light mode" : "Switch to dark mode",
      );
    }
  };
  try {
    applyTheme(localStorage.getItem(THEME_KEY) || "light");
  } catch (e) {}
  const ICON = {
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    heart:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/></svg>',
  };
  UV.icons = ICON;

  /* ---------- toasts (also replaces alert()) ---------- */
  UV.toast = (msg, type = "info", ms = 4200) => {
    let box = document.getElementById("uvToasts");
    if (!box) {
      box = document.createElement("div");
      box.id = "uvToasts";
      box.setAttribute("aria-live", "polite");
      document.body.appendChild(box);
    }
    const t = document.createElement("div");
    t.className = `uv-toast ${type}`;
    t.textContent = String(msg);
    box.appendChild(t);
    requestAnimationFrame(() => t.classList.add("in"));
    setTimeout(() => {
      t.classList.remove("in");
      setTimeout(() => t.remove(), 300);
    }, ms);
  };
  window.alert = (m) =>
    UV.toast(
      m,
      /fail|error|invalid|can.t|cannot|required|not /i.test(String(m))
        ? "error"
        : "success",
    );

  /* ---------- saved events (wishlist, per browser) ---------- */
  const SAVE_KEY = "uv_saved";
  UV.saved = () => {
    try {
      return JSON.parse(localStorage.getItem(SAVE_KEY) || "[]").map(Number);
    } catch (e) {
      return [];
    }
  };
  UV.isSaved = (id) => UV.saved().includes(Number(id));
  UV.toggleSaved = (id) => {
    id = Number(id);
    let s = UV.saved();
    const on = !s.includes(id);
    s = on ? [...s, id] : s.filter((x) => x !== id);
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(s));
    } catch (e) {}
    $$(`.save-btn[data-id="${id}"]`).forEach((b) => {
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on);
    });
    UV.toast(on ? "Saved to your list" : "Removed from saved", "success", 1800);
    document.dispatchEvent(new CustomEvent("uv:saved", { detail: { id, on } }));
    return on;
  };
  UV.saveBtn = (id) =>
    `<button type="button" class="save-btn${UV.isSaved(id) ? " on" : ""}" data-id="${id}" aria-pressed="${UV.isSaved(id)}" aria-label="Save event">${ICON.heart}</button>`;
  document.addEventListener(
    "click",
    (e) => {
      const b = e.target.closest(".save-btn");
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      UV.toggleSaved(b.dataset.id);
    },
    true,
  );

  /* ---------- countdown ---------- */
  UV.countdown = (date, time = "00:00") => {
    const start = new Date(`${date}T${String(time).slice(0, 5)}:00`);
    if (isNaN(start)) return "";
    const diff = start - Date.now();
    if (diff <= 0)
      return Date.now() - start < 6 * 3600e3 ? "Happening now" : "Ended";
    const d = Math.floor(diff / 864e5),
      h = Math.floor((diff % 864e5) / 36e5),
      m = Math.floor((diff % 36e5) / 6e4);
    return d > 0
      ? `Starts in ${d}d ${h}h`
      : h > 0
        ? `Starts in ${h}h ${m}m`
        : `Starts in ${m}m`;
  };
  const tickCountdowns = () =>
    $$("[data-countdown]").forEach((el) => {
      const [d, t] = el.dataset.countdown.split("|");
      const txt = UV.countdown(d, t);
      el.textContent = txt;
      el.classList.toggle("is-live", txt === "Happening now");
      el.classList.toggle("is-over", txt === "Ended");
    });
  setInterval(tickCountdowns, 30000);

  /* ---------- count-up ---------- */
  const countUp = (el) => {
    if (el.dataset.counted) return;
    el.dataset.counted = 1;
    const m = el.textContent.trim().match(/^(\D*?)([\d,]+)(\+?)$/);
    if (!m) return;
    const end = parseInt(m[2].replace(/,/g, ""), 10);
    if (!end || reduce) return;
    const t0 = performance.now(),
      dur = 1100;
    const step = (t) => {
      const p = Math.min(1, (t - t0) / dur),
        v = Math.round(end * (1 - Math.pow(1 - p, 3)));
      el.textContent = m[1] + v.toLocaleString("en-US") + m[3];
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  /* ---------- scroll reveal + dynamic bits ---------- */
  const REVEAL =
    ".uv-section-head, .uv-feature-card, .uv-ev-card, .event-card, .uv-media-card, .uv-campus-life .container > *, .promo-v2-shell, .info-card, .panel, .stat-card, .org-card, .detail-layout > *";
  const io =
    "IntersectionObserver" in window && !reduce
      ? new IntersectionObserver(
          (en) =>
            en.forEach((x) => {
              if (x.isIntersecting) {
                x.target.classList.add("in");
                io.unobserve(x.target);
                if (x.target.matches(".stat-card")) {
                  const s = x.target.querySelector("strong");
                  if (s) countUp(s);
                }
              }
            }),
          { threshold: 0.12, rootMargin: "0px 0px -40px 0px" },
        )
      : null;
  let delayIdx = 0;
  const scan = () => {
    tickCountdowns();
    if (!io) {
      $$(".stat-card strong").forEach(countUp);
      return;
    }
    $$(REVEAL).forEach((el) => {
      if (el.dataset.fx) return;
      el.dataset.fx = 1;
      el.classList.add("fx-reveal");
      el.style.setProperty("--fx-d", `${(delayIdx++ % 6) * 70}ms`);
      io.observe(el);
    });
    // safety: never leave content hidden
    setTimeout(
      () =>
        $$(".fx-reveal:not(.in)").forEach((el) => {
          const r = el.getBoundingClientRect();
          if (r.top < innerHeight) el.classList.add("in");
        }),
      1600,
    );
  };
  let scanT;
  const scanSoon = () => {
    clearTimeout(scanT);
    scanT = setTimeout(scan, 80);
  };
  new MutationObserver(scanSoon).observe(document.documentElement, {
    childList: true,
    subtree: true,
  });

  /* ---------- tilt + glare on cards ---------- */
  if (matchMedia("(hover:hover) and (pointer:fine)").matches && !reduce) {
    let cur = null;
    document.addEventListener("pointermove", (e) => {
      const c = e.target.closest(".uv-ev-card, .event-card, .uv-feature-card");
      if (cur && cur !== c) {
        cur.style.transform = "";
        cur = null;
      }
      if (!c) return;
      cur = c;
      const r = c.getBoundingClientRect(),
        x = (e.clientX - r.left) / r.width,
        y = (e.clientY - r.top) / r.height;
      c.style.setProperty("--gx", `${x * 100}%`);
      c.style.setProperty("--gy", `${y * 100}%`);
      c.style.transform = `perspective(900px) rotateX(${(0.5 - y) * 7}deg) rotateY(${(x - 0.5) * 9}deg) translateY(-4px)`;
      c.classList.add("tilting");
    });
    document.addEventListener(
      "pointerleave",
      () => {
        if (cur) {
          cur.style.transform = "";
          cur = null;
        }
      },
      true,
    );
  }

  /* ---------- hero parallax ---------- */
  const hero = document.querySelector(".hero");
  if (hero && !reduce) {
    let tick = false;
    addEventListener(
      "scroll",
      () => {
        if (tick) return;
        tick = true;
        requestAnimationFrame(() => {
          const y = Math.min(scrollY, 900);
          hero.style.setProperty("--py", `${y * 0.22}px`);
          hero.style.setProperty("--py2", `${y * 0.4}px`);
          tick = false;
        });
      },
      { passive: true },
    );
  }

  /* ---------- boot ---------- */
  document.addEventListener("DOMContentLoaded", () => {
    // theme button
    const b = document.createElement("button");
    b.id = "uvThemeBtn";
    b.type = "button";
    b.className = "uv-theme-btn";
    b.onclick = () => {
      const t =
        document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      try {
        localStorage.setItem(THEME_KEY, t);
      } catch (e) {}
      applyTheme(t);
      document.dispatchEvent(new CustomEvent("uv:theme"));
    };
    document.body.appendChild(b);
    applyTheme(document.documentElement.dataset.theme || "light");
    // skeleton placeholders for loading states
    $$("#homeEvents .empty, #eventsGrid .empty").forEach((el) => {
      el.outerHTML = Array.from(
        { length: 3 },
        () =>
          '<div class="skeleton-card"><i></i><b></b><b class="s"></b></div>',
      ).join("");
    });
    document.body.classList.add("fx-ready");
    scan();
  });
})();
