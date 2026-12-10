/* Event extras: QR ticket, calendar, share, map, reviews */
(() => {
  const UV = (window.UV = window.UV || {});
  const esc = (v = "") =>
    String(v).replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = (date, time) =>
    `${date.replace(/-/g, "")}T${String(time || "00:00")
      .slice(0, 5)
      .replace(":", "")}00`;
  const loadQR = () =>
    new Promise((res, rej) => {
      if (window.qrcode) return res();
      const s = document.createElement("script");
      s.src = `${ROOT}assets/vendor/qrcode.js`;
      s.onload = res;
      s.onerror = rej;
      document.head.appendChild(s);
    });
  const fmtDate = (d) =>
    new Date(`${d}T00:00:00`).toLocaleDateString("en", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  const fmtTime = (t) => {
    const [h, m] = String(t || "00:00").split(":");
    const hh = +h;
    return `${hh % 12 || 12}:${m} ${hh >= 12 ? "PM" : "AM"}`;
  };

  /* ---------- download ticket as PNG ---------- */
  const wrapText = (ctx, text, maxW) => {
    const words = String(text || "").split(/\s+/);
    const lines = [];
    let line = "";
    words.forEach((w) => {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > maxW && line) {
        lines.push(line);
        line = w;
      } else line = test;
    });
    if (line) lines.push(line);
    return lines;
  };
  async function downloadTicket(t, btn) {
    try {
      if (btn) btn.disabled = true;
      await loadQR();
      const qr = qrcode(0, "M");
      qr.addData(
        `UNIVIBE|EVENT:${t.eventId}|UID:${t.uid || "-"}|NAME:${t.name || "-"}`,
      );
      qr.make();
      const S = 2,
        W = 760,
        PAD = 44;
      const c = document.createElement("canvas");
      const ctx = c.getContext("2d");
      const sans = '"DM Sans", "Segoe UI", Arial, sans-serif',
        head = '"Manrope", "Segoe UI", Arial, sans-serif';
      ctx.font = `800 34px ${head}`;
      const titleLines = wrapText(ctx, t.title, W - PAD * 2);
      const headH = 96 + titleLines.length * 42;
      const rows = [
        ["DATE", fmtDate(t.date)],
        ["TIME", fmtTime(t.time)],
        ["VENUE", t.venue],
      ];
      if (t.university) rows.push(["UNIVERSITY", t.university]);
      rows.push(["ATTENDEE", `${t.name || ""}${t.uid ? " · " + t.uid : ""}`]);
      const QR = 240,
        infoW = W - PAD * 2 - QR - 36;
      ctx.font = `700 22px ${sans}`;
      const prepared = rows.map(([k, v]) => ({
        k,
        lines: wrapText(ctx, v, infoW),
      }));
      const infoH = prepared.reduce(
        (h, r) => h + 22 + r.lines.length * 28 + 20,
        0,
      );
      const bodyH = Math.max(infoH, QR + 50) + PAD;
      const H = headH + bodyH + 70;
      c.width = W * S;
      c.height = H * S;
      ctx.scale(S, S);
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, W, H);
      const g = ctx.createLinearGradient(0, 0, W, headH);
      g.addColorStop(0, "#1d4ed8");
      g.addColorStop(1, "#7c3aed");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, headH);
      ctx.fillStyle = "rgba(255,255,255,.85)";
      ctx.font = `700 15px ${sans}`;
      ctx.fillText("UNIVIBE  ·  ADMIT ONE", PAD, 46);
      ctx.fillStyle = "#fff";
      ctx.font = `800 34px ${head}`;
      titleLines.forEach((l, i) => ctx.fillText(l, PAD, 92 + i * 42));
      let y = headH + PAD;
      prepared.forEach((r) => {
        ctx.fillStyle = "#7a8aa3";
        ctx.font = `600 14px ${sans}`;
        ctx.fillText(r.k, PAD, y);
        ctx.fillStyle = "#14233a";
        ctx.font = `700 22px ${sans}`;
        r.lines.forEach((l, i) => ctx.fillText(l, PAD, y + 28 + i * 28));
        y += 22 + r.lines.length * 28 + 20;
      });
      const qx = W - PAD - QR,
        qy = headH + PAD - 12;
      ctx.strokeStyle = "#e2e9f3";
      ctx.lineWidth = 2;
      ctx.strokeRect(qx - 12, qy - 12, QR + 24, QR + 24);
      const n = qr.getModuleCount(),
        cell = QR / n;
      ctx.fillStyle = "#0b1b33";
      for (let r = 0; r < n; r++)
        for (let col = 0; col < n; col++)
          if (qr.isDark(r, col))
            ctx.fillRect(
              qx + col * cell,
              qy + r * cell,
              Math.ceil(cell),
              Math.ceil(cell),
            );
      ctx.fillStyle = "#7a8aa3";
      ctx.font = `500 14px ${sans}`;
      ctx.textAlign = "center";
      ctx.fillText("Show this code at the entrance", qx + QR / 2, qy + QR + 38);
      ctx.textAlign = "left";
      ctx.strokeStyle = "#e2e9f3";
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(0, H - 62);
      ctx.lineTo(W, H - 62);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#7a8aa3";
      ctx.font = `500 14px ${sans}`;
      ctx.fillText("Keep this ticket safe · univibe", PAD, H - 28);
      const fileName = `univibe-ticket-${String(t.title || "event")
        .replace(/\W+/g, "-")
        .toLowerCase()}.png`;
      const host =
        btn && btn.closest("dialog") ? btn.closest("dialog") : document.body; // modal dialogs make the rest of the page inert
      const a = document.createElement("a");
      a.download = fileName;
      a.style.display = "none";
      const blob = await new Promise((res) => {
        try {
          c.toBlob(res, "image/png");
        } catch (e) {
          res(null);
        }
      });
      a.href = blob ? URL.createObjectURL(blob) : c.toDataURL("image/png");
      host.append(a);
      a.click();
      setTimeout(() => {
        a.remove();
        if (blob) URL.revokeObjectURL(a.href);
      }, 4000);
      if (UV.toast) UV.toast("Ticket saved to your downloads", "success");
    } catch (err) {
      console.error("Ticket download failed:", err);
      if (UV.toast)
        UV.toast(
          "Could not download the ticket (" +
            ((err && err.message) || "error") +
            "). Try Print instead.",
          "error",
        );
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  /* ---------- QR ticket ---------- */
  UV.showTicket = async (t) => {
    let svg = "";
    try {
      await loadQR();
      const qr = qrcode(0, "M");
      qr.addData(
        `UNIVIBE|EVENT:${t.eventId}|UID:${t.uid || "-"}|NAME:${t.name || "-"}`,
      );
      qr.make();
      svg = qr.createSvgTag({ cellSize: 5, margin: 0, scalable: true });
    } catch (e) {
      svg = '<p class="muted">QR unavailable</p>';
    }
    const dlg = document.createElement("dialog");
    dlg.className = "ticket-dialog";
    dlg.innerHTML = `<div class="ticket">${t.notice ? `<div class="ticket-notice" role="status">${esc(t.notice)}</div>` : ""}<div class="ticket-top"><span>UNIVIBE · ADMIT ONE</span><h2>${esc(t.title)}</h2></div><div class="ticket-body"><div class="ticket-info"><div><small>Date</small><b>${esc(fmtDate(t.date))}</b></div><div><small>Time</small><b>${esc(fmtTime(t.time))}</b></div><div><small>Venue</small><b>${esc(t.venue)}</b></div>${t.university ? `<div><small>University</small><b>${esc(t.university)}</b></div>` : ""}<div><small>Attendee</small><b>${esc(t.name || "")}${t.uid ? " · " + esc(t.uid) : ""}</b></div></div><div class="ticket-qr">${svg}<small>Show this code at the entrance</small></div></div><div class="ticket-actions"><button type="button" class="btn btn-soft" data-print>Print</button><button type="button" class="btn btn-soft" data-download>Download ticket</button><button type="button" class="btn btn-primary" data-close>Done</button></div></div>`;
    document.body.append(dlg);
    const done = () => {
      dlg.close();
    };
    dlg.querySelector("[data-close]").onclick = done;
    dlg.querySelector("[data-download]").onclick = () =>
      downloadTicket(t, dlg.querySelector("[data-download]"));
    dlg.querySelector("[data-print]").onclick = () => {
      dlg.classList.add("printing");
      window.print();
      dlg.classList.remove("printing");
    };
    dlg.addEventListener(
      "close",
      () => {
        dlg.remove();
        if (t.onClose) t.onClose();
      },
      { once: true },
    );
    dlg.showModal();
  };

  /* ---------- calendar helpers ---------- */
  const place = (e) => [e.venue, e.university].filter(Boolean).join(", ");
  const googleUrl = (e) =>
    `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(e.title)}&dates=${stamp(e.event_date, e.start_time)}/${stamp(e.event_date, e.end_time || e.start_time)}&details=${encodeURIComponent((e.description || "").slice(0, 400) + "\n\nvia UniVibe")}&location=${encodeURIComponent(place(e))}`;
  const downloadIcs = (e) => {
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//UniVibe//EN",
      "BEGIN:VEVENT",
      `UID:univibe-${e.id}@univibe`,
      `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, "")}`,
      `DTSTART:${stamp(e.event_date, e.start_time)}`,
      `DTEND:${stamp(e.event_date, e.end_time || e.start_time)}`,
      `SUMMARY:${e.title.replace(/[,;]/g, " ")}`,
      `LOCATION:${place(e).replace(/[,;]/g, " ")}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
    a.download = `${e.title.replace(/\W+/g, "-").toLowerCase()}.ics`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  /* ---------- details page enhancement ---------- */
  UV.enhanceDetails = (e) => {
    const copy = document.querySelector(".detail-copy");
    const main = document.querySelector(".detail-main");
    if (!copy || !main) return;
    const h1 = copy.querySelector("h1");
    const bar = document.createElement("div");
    bar.className = "ev-toolbar";
    bar.innerHTML = `<span class="cd-chip inline" data-countdown="${e.event_date}|${String(e.start_time || "00:00").slice(0, 5)}"></span>${UV.saveBtn(e.id).replace('class="save-btn', 'class="save-btn inline-btn')}<button type="button" class="ev-btn" data-share>Share</button><div class="ev-menu"><button type="button" class="ev-btn" data-cal>Add to calendar ▾</button><div class="ev-menu-list" hidden><a target="_blank" rel="noopener" href="${googleUrl(e)}">Google Calendar</a><button type="button" data-ics>Download .ics file</button></div></div>`;
    h1.after(bar);
    const saveBtn = bar.querySelector(".save-btn");
    saveBtn.insertAdjacentHTML("beforeend", "<span>Save</span>");
    bar.querySelector("[data-share]").onclick = async () => {
      const url = location.href;
      try {
        if (navigator.share)
          await navigator.share({
            title: e.title,
            text: `Join me at ${e.title} on UniVibe`,
            url,
          });
        else {
          await navigator.clipboard.writeText(url);
          UV.toast("Link copied to clipboard", "success");
        }
      } catch (x) {}
    };
    const menu = bar.querySelector(".ev-menu-list");
    bar.querySelector("[data-cal]").onclick = (ev) => {
      ev.stopPropagation();
      menu.hidden = !menu.hidden;
    };
    document.addEventListener("click", () => (menu.hidden = true));
    bar.querySelector("[data-ics]").onclick = () => downloadIcs(e);

    const extra = document.createElement("section");
    extra.className = "ev-extra";
    extra.innerHTML = `<h3>Location</h3><div class="ev-map"><iframe loading="lazy" referrerpolicy="no-referrer-when-downgrade" title="Map" src="https://www.google.com/maps?q=${encodeURIComponent(place(e))}&output=embed"></iframe></div><a class="ev-maplink" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place(e))}">Open ${esc(place(e))} in Google Maps ↗</a><h3 class="ev-rev-title">Reviews</h3><div id="evReviews"><p class="muted">Loading reviews…</p></div>`;
    main.append(extra);
    loadReviews(e);
  };

  /* ---------- reviews ---------- */
  const stars = (n) =>
    `<span class="stars" aria-label="${n} out of 5">${"★".repeat(Math.round(n))}${"☆".repeat(5 - Math.round(n))}</span>`;
  async function loadReviews(e) {
    const box = document.getElementById("evReviews");
    if (!box) return;
    try {
      const r = await api("event_reviews", { id: e.id });
      let html = r.count
        ? `<div class="rev-sum"><b>${r.average.toFixed(1)}</b>${stars(r.average)}<small>${r.count} review${r.count === 1 ? "" : "s"}</small></div>`
        : '<p class="muted">No reviews yet.</p>';
      html += r.reviews
        .map(
          (x) =>
            `<div class="rev"><div><strong>${esc(x.full_name)}</strong>${stars(x.rating)}</div>${x.comment ? `<p>${esc(x.comment)}</p>` : ""}</div>`,
        )
        .join("");
      if (r.can_review)
        html += `<form class="rev-form"><strong>${r.mine ? "Update your review" : "Rate this event"}</strong><div class="rev-pick">${[1, 2, 3, 4, 5].map((i) => `<label><input type="radio" name="rating" value="${i}" ${r.mine && r.mine.rating === i ? "checked" : ""}><span>★</span></label>`).join("")}</div><textarea name="comment" maxlength="500" placeholder="Share your experience (optional)">${esc(r.mine?.comment || "")}</textarea><button class="btn btn-primary btn-sm">Submit review</button></form>`;
      box.innerHTML = html;
      const f = box.querySelector(".rev-form");
      if (f)
        f.onsubmit = async (ev) => {
          ev.preventDefault();
          const d = Object.fromEntries(new FormData(f));
          try {
            const x = await api("add_review", {
              event_id: e.id,
              rating: d.rating,
              comment: d.comment,
            });
            UV.toast(x.message, "success");
            loadReviews(e);
          } catch (er) {
            UV.toast(er.message, "error");
          }
        };
    } catch (er) {
      box.innerHTML = '<p class="muted">Reviews are unavailable right now.</p>';
    }
  }
})();
