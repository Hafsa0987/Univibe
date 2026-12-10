const form = document.getElementById("orgRegisterForm"),
  alertBox = document.getElementById("orgRegisterAlert");
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  try {
    const r = await api("organizer_register", data);
    const emailMessage =
      r.email_status === "sent"
        ? " A welcome email has been sent to your inbox."
        : r.email_status === "not_configured"
          ? " Welcome emails are not configured yet."
          : " We couldn't send the welcome email.";
    form.reset();
    // No auto-redirect: the message stays until the organizer clicks Continue.
    showSuccessContinue(
      alertBox,
      (r.message || "Account created.") + emailMessage,
      "Continue to my dashboard",
      PAGES + "organizer-dashboard.html",
    );
    form.querySelector("button").disabled = true;
  } catch (err) {
    showAlert(alertBox, err.message, "error");
  }
});
