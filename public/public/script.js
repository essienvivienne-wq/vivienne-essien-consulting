// Rename to script.js and place inside public.
const form = document.getElementById("bookingForm");
const message = document.getElementById("formMessage");
const year = document.getElementById("year");
if (year) year.textContent = new Date().getFullYear();
const dateInput = form?.querySelector('input[name="preferred_date"]');
if (dateInput) dateInput.min = new Date().toISOString().slice(0, 10);

form?.addEventListener("submit", async (event) => {
  event.preventDefault();
  message.textContent = "Sending your request…";
  const data = Object.fromEntries(new FormData(form).entries());
  try {
    const response = await fetch("/api/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Unable to send request.");
    message.textContent = result.message;
    form.reset();
    if (dateInput) dateInput.min = new Date().toISOString().slice(0, 10);
  } catch (error) {
    message.textContent = error.message || "Something went wrong. Please try again.";
  }
});
