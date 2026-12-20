// The language menu is a popover (opened and closed by the browser, from popovertarget); this
// only keeps aria-expanded in step and places the menu by its button. Every current browser
// has popover; an older one shows the language links in place, which still work.
document.addEventListener("DOMContentLoaded", () => {
  for (const switcher of document.querySelectorAll<HTMLElement>("[data-language-switcher]")) {
    const button = switcher.querySelector<HTMLButtonElement>("[data-language-switcher-button]");
    const menu = switcher.querySelector<HTMLElement>("[data-language-switcher-menu]");
    if (button === null || menu === null) continue;
    const site = switcher.closest<HTMLElement>(".site");

    // Every language has the same sections under the same ids: keep the reader's place.
    menu.addEventListener("click", (event) => {
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (link !== null && link.hash === "" && window.location.hash !== "") link.hash = window.location.hash;
    });

    menu.addEventListener("toggle", (event) => {
      const isOpen = event.newState === "open";
      button.setAttribute("aria-expanded", String(isOpen));
      switcher.classList.toggle("is-open", isOpen);
      site?.classList.toggle("is-language-menu-open", isOpen);
      if (!isOpen) return;
      const rect = button.getBoundingClientRect();
      const isRtl = document.documentElement.dir === "rtl";
      // The switcher sits at the foot of the sidebar: open upwards when there's no room below,
      // and line up with whichever edge of the screen the button is nearer.
      const opensUp = rect.bottom + 10 + menu.offsetHeight > window.innerHeight;
      menu.style.top = opensUp ? `${Math.max(8, rect.top - 10 - menu.offsetHeight)}px` : `${rect.bottom + 10}px`;
      const nearStart = isRtl ? rect.right > window.innerWidth / 2 : rect.left < window.innerWidth / 2;
      const fromLeft = nearStart !== isRtl;
      menu.style.left = fromLeft ? `${rect.left}px` : "auto";
      menu.style.right = fromLeft ? "auto" : `${window.innerWidth - rect.right}px`;
      menu.querySelector("a")?.focus();
    });
  }
});
