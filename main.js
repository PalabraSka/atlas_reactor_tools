"use strict";

(() => {
  const freelancers = [
    { name: "Asana", image: "Asana-Game_Portrait.webp" },
    { name: "Aurora", image: "Aurora-Game_Portrait.webp" },
    { name: "Blackburn", image: "Blackburn-Game_Portrait.webp" },
    { name: "Brynn", image: "Brynn-Game_Portrait.webp" },
    { name: "Celeste", image: "Celeste-Game_Portrait.webp" },
    { name: "Dr. Finn", image: "Dr._Finn-Game_Portrait.webp" },
    { name: "Elle", image: "Elle-Game_Portrait.webp" },
    { name: "Garrison", image: "Garrison-Game_Portrait.webp" },
    { name: "Gremolitions Inc.", image: "Gremolitions_Inc.-Game_Portrait.webp" },
    { name: "Grey", image: "Grey-Game_Portrait.webp" },
    { name: "Helio", image: "Helio-Game_Portrait.webp" },
    { name: "Isadora", image: "Isadora-Game_Portrait.webp" },
    { name: "Juno", image: "Juno-Game_Portrait.webp" },
    { name: "Kaigin", image: "Kaigin-Game_Portrait.webp" },
    { name: "Khita", image: "Khita-Game_Portrait.webp" },
    { name: "Lex", image: "Lex-Game_Portrait.webp" },
    { name: "Lockwood", image: "Lockwood-Game_Portrait.webp" },
    { name: "Magnus", image: "Magnus-Game_Portrait.webp" },
    { name: "Meridian", image: "Meridian-Game_Portrait.webp" },
    { name: "Nev", image: "Nev-Game_Portrait.webp" },
    { name: "Nix", image: "Nix-Game_Portrait.webp" },
    { name: "Orion", image: "Orion-Game_Portrait.webp" },
    { name: "Oz", image: "Oz-Game_Portrait.webp" },
    { name: "Phaedra", image: "Phaedra-Game_Portrait.webp" },
    { name: "PuP", image: "PuP-Game_Portrait.webp" },
    { name: "Quark", image: "Quark-Game_Portrait.webp" },
    { name: "Rampart", image: "Rampart-Game_Portrait.webp" },
    { name: "Rask", image: "Rask-Game_Portrait.webp" },
    { name: "Su-Ren", image: "Su-Ren-Game_Portrait.webp" },
    { name: "Titus", image: "Titus-Game_Portrait.webp" },
    { name: "Tol-Ren", image: "Tol-Ren-Game_Portrait.webp" },
    { name: "Vonn", image: "Vonn-Game_Portrait.webp" },
    { name: "Zuki", image: "Zuki-Game_Portrait.webp" }
  ];

  const grid = document.querySelector("#freelancer-grid");
  const search = document.querySelector("#freelancer-search");
  const total = document.querySelector("#roster-total");
  const resultCount = document.querySelector("#results-count");
  const emptyState = document.querySelector("#empty-state");

  function createCard(freelancer) {
    const item = document.createElement("li");
    const card = document.createElement("article");
    card.className = "freelancer-card";

    const image = document.createElement("img");
    image.className = "freelancer-portrait";
    image.src = `assets/freelancers/${freelancer.image}`;
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    image.addEventListener("error", () => {
      const placeholder = document.createElement("span");
      placeholder.className = "portrait-placeholder";
      placeholder.setAttribute("aria-hidden", "true");
      placeholder.textContent = freelancer.name.charAt(0);
      image.replaceWith(placeholder);
    }, { once: true });

    const name = document.createElement("h2");
    name.className = "freelancer-name";
    name.textContent = freelancer.name;

    card.append(image, name);
    item.append(card);
    return item;
  }

  function normalizeSearchValue(value) {
    return value.toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  }

  function renderRoster(query) {
    const normalizedQuery = normalizeSearchValue(query);
    const visibleFreelancers = freelancers.filter((freelancer) =>
      normalizeSearchValue(freelancer.name).includes(normalizedQuery)
    );
    const fragment = document.createDocumentFragment();

    visibleFreelancers.forEach((freelancer) => {
      fragment.append(createCard(freelancer));
    });

    grid.replaceChildren(fragment);
    resultCount.textContent = `Showing ${visibleFreelancers.length} of ${freelancers.length} freelancers`;
    emptyState.hidden = visibleFreelancers.length > 0;
  }

  total.textContent = String(freelancers.length);
  search.addEventListener("input", () => renderRoster(search.value));
  document.addEventListener("keydown", (event) => {
    if (event.key === "/" && document.activeElement !== search && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      search.focus();
    }
  });

  renderRoster("");
})();