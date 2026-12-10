const requestedRole = new URLSearchParams(location.search).get("role");
if (requestedRole === "organizer") {
  document.getElementById("loginHeading").textContent = "Organizer sign in";
  document.getElementById("loginSubheading").textContent =
    "Sign in to manage your events, packages and registrations.";
  document.querySelector('[data-role="organizer"]').classList.add("active");
} else if (requestedRole === "student") {
  document.getElementById("loginHeading").textContent = "Student sign in";
  document.getElementById("loginSubheading").textContent =
    "Discover events and manage your registrations.";
  document.querySelector('[data-role="student"]').classList.add("active");
}
const signupPrompt = document.getElementById("loginSignupLink");
if (signupPrompt) {
  const signupLink = document.createElement("a");
  signupLink.href =
    requestedRole === "organizer"
      ? PAGES + "organizer-register.html"
      : PAGES + "register.html";
  signupLink.textContent =
    requestedRole === "organizer" ? "Organizer signup" : "Student signup";
  signupPrompt.replaceChildren(
    document.createTextNode("Don't have an account? "),
    signupLink,
  );
}
const passwordField = document.getElementById("passwordField");
if (passwordField) {
  const forgotLink = document.createElement("a");
  forgotLink.className = "forgot-password-link";
  forgotLink.href = PAGES + "forgot-password.html";
  forgotLink.textContent = "Forgot password?";
  passwordField.closest(".field").append(forgotLink);
}
document.getElementById("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  try {
    const r = await api("login", {
      email: f.get("email"),
      password: f.get("password"),
    });
    redirectAfterAuth(r.user, "loginAlert");
  } catch (err) {
    showAlert(document.getElementById("loginAlert"), err.message, "error");
  }
});
initGoogleSignIn({ formId: "loginForm", alertId: "loginAlert" });
