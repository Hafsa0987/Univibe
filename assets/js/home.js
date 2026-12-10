// --- HERO SLIDER: Handles automatic and manual navigation between hero slides ---
(() => {
  const slides = [...document.querySelectorAll(".hero-slide")],
    dots = [...document.querySelectorAll(".dot")];
  if (slides.length) {
    let current = 0,
      timer = null;
    const show = (i) => {
      current = (i + slides.length) % slides.length;
      slides.forEach((slide, n) => {
        slide.classList.toggle("active", n === current);
        slide.setAttribute("aria-hidden", String(n !== current));
      });
      dots.forEach((dot, n) => {
        dot.classList.toggle("active", n === current);
        dot.setAttribute("aria-current", n === current ? "true" : "false");
      });
    };
    const restart = () => {
      clearInterval(timer);
      timer = setInterval(() => show(current + 1), 4500);
    };
    document.querySelector(".next")?.addEventListener("click", () => {
      show(current + 1);
      restart();
    });
    document.querySelector(".prev")?.addEventListener("click", () => {
      show(current - 1);
      restart();
    });
    dots.forEach((dot, i) =>
      dot.addEventListener("click", () => {
        show(i);
        restart();
      }),
    );
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) clearInterval(timer);
      else restart();
    });
    show(0);
    restart();
  }
  // --- EVENT ICONS: Defines SVG icons for event time and venue ---
  const ICON_CLOCK =
    '<svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  const ICON_PIN =
    '<svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>';
  const time12 = (value) => {
    const [h, m] = String(value || "00:00")
      .split(":")
      .map(Number);
    return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
  };
  // --- HOME EVENT CARDS: Dynamically generates event cards using database information ---
  const homeEventCard = (e) => {
    const d = new Date(`${e.event_date}T00:00:00`);
    const day = d.getDate();
    const month = d.toLocaleString("en", { month: "short" });
    const cat = String(e.category || "")
      .toLowerCase()
      .replace(/[^a-z]/g, "");
    return `<a class="uv-ev-card" href="${PAGES}event-details.html?id=${e.id}">
      <div class="uv-ev-media">
        <img src="${escapeHtml(safeImageUrl(e.image_url))}" onerror="this.onerror=null;this.src='${ROOT}assets/images/event-01.jpg'" alt="${escapeHtml(e.title)}">
        <span class="uv-ev-date"><b>${day}</b><span>${month}</span></span>
        <span class="uv-ev-cat cat-${cat}">${escapeHtml(e.category)}</span>
        ${window.UV ? UV.saveBtn(e.id) : ""}<span class="cd-chip" data-countdown="${e.event_date}|${String(e.start_time || "00:00").slice(0, 5)}"></span>
      </div>
      <div class="uv-ev-body">
        <h3>${escapeHtml(e.title)}</h3>
        <div class="uv-ev-meta">
          <span>${ICON_CLOCK}${time12(e.start_time)} – ${time12(e.end_time)}</span>
          <span>${ICON_PIN}${escapeHtml(e.venue)}</span>
        </div>
        <span class="uv-ev-go" aria-hidden="true">→</span>
      </div>
    </a>`;
  };
  const target = document.getElementById("homeEvents");
  if (target)
    api("events")
      .then((r) => {
        target.innerHTML =
          r.events.slice(0, 4).map(homeEventCard).join("") ||
          '<div class="empty">No upcoming events yet. Check back soon.</div>';
      })
      .catch(
        () =>
          (target.innerHTML =
            '<div class="empty">Could not load events. Check that PHP and MySQL are running.</div>'),
      );

  // Subtle scroll-in motion and pause off-screen videos to keep the page smooth.
  const animatedItems = document.querySelectorAll(
    ".uv-media-card, .uv-media-photo, .uv-feature-card, .uv-ev-card, .promo-v2-benefit",
  );
  if (
    "IntersectionObserver" in window &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    const revealObserver = new IntersectionObserver(
      (entries, observer) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("uv-is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 },
    );
    animatedItems.forEach((item) => {
      item.classList.add("uv-reveal");
      revealObserver.observe(item);
    });
  }
  const mediaVideos = document.querySelectorAll(".uv-media-frame video");
  if ("IntersectionObserver" in window) {
    const videoObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) entry.target.pause();
        });
      },
      { threshold: 0.15 },
    );
    mediaVideos.forEach((video) => videoObserver.observe(video));
  }
})();
