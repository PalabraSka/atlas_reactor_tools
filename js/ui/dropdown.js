// js/ui/dropdown.js
export function initDropdown(dropdownId, onChange) {
  const dropdown = document.getElementById(dropdownId);
  if (!dropdown) return;

  const trigger = dropdown.querySelector(".select-trigger");
  const valueLabel = dropdown.querySelector(".select-value");
  const menu = dropdown.querySelector(".select-menu");
  const options = dropdown.querySelectorAll(".select-option");

  const closeMenu = () => {
    dropdown.classList.remove("is-open");
    trigger.setAttribute("aria-expanded", "false");
    menu.hidden = true;
  };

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
      closeMenu();

      if (typeof onChange === "function") {
        onChange(option.dataset.value);
      }
    });
  });

  document.addEventListener("click", (e) => {
    if (!dropdown.contains(e.target)) closeMenu();
  });

  // Optional: close with Escape key
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeMenu();
  });
}

