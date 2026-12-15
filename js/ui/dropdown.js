const dropdown = document.getElementById("time-range-dropdown");
const trigger = dropdown.querySelector(".select-trigger");
const valueLabel = dropdown.querySelector(".select-value");
const menu = dropdown.querySelector(".select-menu");
const options = dropdown.querySelectorAll(".select-option");

trigger.addEventListener("click", () => {
  const isOpen = dropdown.classList.toggle("is-open");
  trigger.setAttribute("aria-expanded", isOpen);
  menu.hidden = !isOpen;
});

options.forEach((option) => {
  option.addEventListener("click", () => {
    options.forEach((opt) => {
      opt.classList.remove("is-selected");
      opt.setAttribute("aria-selected", "false");
    });
    option.classList.add("is-selected");
    option.setAttribute("aria-selected", "true");
    valueLabel.textContent = option.textContent;

    dropdown.classList.remove("is-open");
    trigger.setAttribute("aria-expanded", "false");
    menu.hidden = true;

    // Trigger your existing filter logic here using option.dataset.value
    console.log("Selected time range:", option.dataset.value);
  });
});

document.addEventListener("click", (e) => {
  if (!dropdown.contains(e.target)) {
    dropdown.classList.remove("is-open");
    trigger.setAttribute("aria-expanded", "false");
    menu.hidden = true;
  }
});
