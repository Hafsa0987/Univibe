document.getElementById("contactForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target;
  const alertBox = document.getElementById("contactAlert");
  const button = form.querySelector("button");
  const label = button.textContent;
  button.disabled = true;
  button.textContent = "Sending…";
  try {
    await api("contact", Object.fromEntries(new FormData(form)));
    showAlert(alertBox, "Thank you! Your message has been sent. We will get back to you soon.");
    form.reset();
  } catch (error) {
    showAlert(alertBox, error.message, "error");
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
});
