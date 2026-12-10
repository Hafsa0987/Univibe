const resetPasswordForm = document.getElementById("resetPasswordForm");
const resetPasswordAlert = document.getElementById("resetPasswordAlert");
const emailFromUrl = new URLSearchParams(location.search).get("email") || "";
resetPasswordForm.elements.email.value = emailFromUrl;
if (emailFromUrl) resetPasswordForm.elements.code.focus();

resetPasswordForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(resetPasswordForm);
  const password = form.get("password");
  if (password !== form.get("confirm_password")) {
    showAlert(resetPasswordAlert, "The passwords do not match.", "error");
    return;
  }
  const submitButton = resetPasswordForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  try {
    const result = await api("reset_password", {
      email: form.get("email"),
      code: form.get("code"),
      password,
    });
    showAlert(resetPasswordAlert, result.message + " Taking you to login...");
    resetPasswordForm.reset();
    setTimeout(() => (location.href = PAGES + "login.html"), 3500);
  } catch (error) {
    showAlert(resetPasswordAlert, error.message, "error");
    submitButton.disabled = false;
  }
});
