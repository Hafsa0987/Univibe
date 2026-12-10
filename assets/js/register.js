document
  .getElementById("registerForm")
  .addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const result = await api("register", {
        full_name: f.get("full_name"),
        university_id: f.get("university_id"),
        email: f.get("email"),
        password: f.get("password"),
        phone: f.get("phone"),
      });
      const message =
        result.email_status === "sent"
          ? "Registration confirmed! A welcome email has been sent to your inbox."
          : result.email_status === "not_configured"
            ? "Registration confirmed! Welcome emails are not configured yet, so no email was sent."
            : "Registration confirmed! We couldn't send the welcome email, but your account is ready.";
      e.target.reset();
      const next = new URLSearchParams(location.search).get("next");
      const allowed = next && /^(event-details\.html\?id=\d+)$/.test(next);
      // No auto-redirect: the message stays until the student clicks Continue.
      showSuccessContinue(
        document.getElementById("registerAlert"),
        message,
        allowed ? "Continue to event" : "Continue to my dashboard",
        allowed ? PAGES + next : PAGES + "student-dashboard.html",
      );
      e.target.querySelector(
        'button[type="submit"], button:not([type])',
      ).disabled = true;
    } catch (err) {
      showAlert(document.getElementById("registerAlert"), err.message, "error");
    }
  });
initGoogleSignIn({
  formId: "registerForm",
  alertId: "registerAlert",
  allowSignup: true,
});
