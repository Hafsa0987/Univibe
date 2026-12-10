const resetRequestForm = document.getElementById("resetRequestForm");
const resetRequestAlert = document.getElementById("resetRequestAlert");
resetRequestForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submitButton = resetRequestForm.querySelector('button[type="submit"]');
  const email = String(
    new FormData(resetRequestForm).get("email") || "",
  ).trim();
  submitButton.disabled = true;
  try {
    const result = await api("request_password_reset", { email });
    showAlert(
      resetRequestAlert,
      result.message + " Redirecting you to enter it...",
    );
    // Long enough to read the message before moving to the code screen.
    setTimeout(
      () =>
        (location.href =
          PAGES + "reset-password.html?email=" + encodeURIComponent(email)),
      3500,
    );
  } catch (error) {
    showAlert(resetRequestAlert, error.message, "error");
    submitButton.disabled = false;
  }
});
