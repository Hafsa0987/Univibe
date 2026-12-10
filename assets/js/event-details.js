const id = new URLSearchParams(location.search).get("id");
const holder = document.getElementById("details");
if (!id) {
  holder.textContent =
    "No event was selected. Please return to the events page.";
} else
  api("event", { id })
    .then((r) => {
      const e = r.event;
      api("track_event_view", { event_id: e.id }).catch(() => {});
      holder.className = "detail-layout";
      holder.innerHTML = `<article class="detail-main"><img src="${escapeHtml(safeImageUrl(e.image_url))}" onerror="this.onerror=null;this.src='${ROOT}assets/images/event-01.jpg'" alt="${escapeHtml(e.title)}"><div class="detail-copy"><span class="tag">${escapeHtml(e.category)}</span><h1>${escapeHtml(e.title)}</h1><p>${escapeHtml(e.description)}</p><h3>About this event</h3><p>Connect with fellow students, learn something new and make the most of your campus experience. Register before the deadline to secure your place.</p></div></article><aside class="detail-side"><h3>Event information</h3><div class="detail-row"><b>Date & time</b>${formatDate(e.event_date)} · ${e.start_time.slice(0, 5)}–${e.end_time.slice(0, 5)}</div><div class="detail-row"><b>Venue</b>${escapeHtml(e.venue)}</div>${e.university ? `<div class="detail-row"><b>University</b><a class="uni-link" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e.university)}">${escapeHtml(e.university)} <span aria-hidden="true">↗</span></a></div>` : ""}<div class="detail-row"><b>Registration deadline</b>${formatDate(e.registration_deadline)}</div><div class="detail-row"><b>Seats remaining</b><span class="seats">${e.seats_left} of ${e.capacity}</span></div><button id="registerEvent" class="btn btn-primary">Register for this event →</button><p class="muted" style="font-size:12px">You’ll be asked to log in before registration.</p></aside>`;
      if (window.UV && UV.enhanceDetails) UV.enhanceDetails(e);
      document.getElementById("registerEvent").onclick = async () => {
        let profile;
        try {
          profile = await api("profile");
        } catch (error) {
          if (error.message.toLowerCase().includes("log in"))
            location.href = `${PAGES}login.html?next=${encodeURIComponent(`event-details.html?id=${e.id}`)}`;
          else alert(error.message);
          return;
        }
        const dialog = document.createElement("dialog");
        dialog.className = "registration-dialog";
        dialog.innerHTML = `<form class="registration-form" method="dialog"><div class="registration-heading"><div><span class="eyebrow">EVENT REGISTRATION</span><h2>Confirm your details</h2><p class="muted">${escapeHtml(e.title)}</p></div><button class="registration-close" type="button" aria-label="Close registration">×</button></div><div class="registration-status" role="status" aria-live="polite"></div><div class="field"><label for="registrationName">Full name</label><input id="registrationName" name="full_name" maxlength="120" autocomplete="name" required></div><div class="field"><label for="registrationUniversityId">University ID</label><input id="registrationUniversityId" name="university_id" maxlength="60" required placeholder="e.g. FA22-BSE-001"></div><div class="registration-actions"><button class="btn btn-outline registration-cancel" type="button">Cancel</button><button class="btn btn-primary" type="submit">Confirm registration</button></div></form>`;
        document.body.append(dialog);
        const form = dialog.querySelector("form");
        const status = dialog.querySelector(".registration-status");
        form.elements.full_name.value = profile.user.full_name || "";
        form.elements.university_id.value = profile.user.university_id || "";
        const closeDialog = () => dialog.close();
        dialog
          .querySelector(".registration-close")
          .addEventListener("click", closeDialog);
        dialog
          .querySelector(".registration-cancel")
          .addEventListener("click", closeDialog);
        dialog.addEventListener("click", (event) => {
          if (event.target === dialog) closeDialog();
        });
        dialog.addEventListener("close", () => dialog.remove(), { once: true });
        form.addEventListener("submit", async (event) => {
          event.preventDefault();
          const submit = form.querySelector('[type="submit"]');
          const values = new FormData(form);
          submit.disabled = true;
          try {
            const result = await api("register_event", {
              event_id: e.id,
              full_name: values.get("full_name"),
              university_id: values.get("university_id"),
            });
            const notice =
              result.email_status === "sent"
                ? "Registration confirmed! A confirmation email with your event details has been sent to your inbox."
                : "Registration confirmed! Email confirmation is not configured yet, so no email was sent.";
            dialog.close();
            // The message stays inside the ticket until the student closes it.
            UV.showTicket({
              eventId: e.id,
              title: e.title,
              date: e.event_date,
              time: e.start_time,
              venue: e.venue,
              university: e.university,
              name: values.get("full_name"),
              uid: values.get("university_id"),
              notice,
              onClose: () => (location.href = PAGES + "student-dashboard.html"),
            });
          } catch (error) {
            status.textContent = error.message;
            submit.disabled = false;
          }
        });
        dialog.showModal();
      };
    })
    .catch((e) => (holder.textContent = e.message));
