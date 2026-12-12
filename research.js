// Links work on their own. On small screens the section list folds into a menu.
(() => {
  "use strict";
  const nav = document.querySelector(".case-nav");
  if (!nav) return;
  const toggle = nav.querySelector("button");
  const current = toggle.querySelector(".current-section");
  const links = Array.from(nav.querySelectorAll('a[href^="#"]'));
  const sections = links.map(link => document.getElementById(link.hash.slice(1)));
  if (sections.some(section => !section)) return;
  const compact = matchMedia("(max-width: 720px)");
  const close = () => toggle.setAttribute("aria-expanded", "false");
  const open = () => toggle.getAttribute("aria-expanded") === "true";
  toggle.addEventListener("click", () => toggle.setAttribute("aria-expanded", String(!open())));
  nav.addEventListener("keydown", event => {
    if (event.key === "Escape" && open()) {
      close();
      toggle.focus({preventScroll:true});
    }
  });
  document.addEventListener("click", event => {
    if (!toggle.contains(event.target)) close();
  });
  nav.addEventListener("focusout", event => {
    if (!nav.contains(event.relatedTarget)) close();
  });
  compact.addEventListener("change", close);

  // The asynchronous 3D view replaces a shorter fixed figure. A link further
  // down the page should keep its destination without taking over a user scroll.
  const viewer = document.getElementById("viewer");
  const target = sections.find(section => "#" + section.id === location.hash);
  if (viewer?.hidden && target && target !== sections[0] && "ResizeObserver" in window) {
    const guard = new AbortController();
    const stop = () => { observer.disconnect(); guard.abort(); };
    const observer = new ResizeObserver(() => {
      if (viewer.hidden) return;
      stop();
      if (location.hash === "#" + target.id) target.scrollIntoView({behavior:"instant"});
    });
    observer.observe(viewer);
    for (const event of ["keydown","pointerdown","wheel","touchstart","pagehide","hashchange"]) {
      window.addEventListener(event, stop, {passive:true, signal:guard.signal});
    }
  }

  let frame, selected;
  function highlight() {
    frame = 0;
    const pageEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
    let index = -1;
    for (let i=0; i<sections.length; i++) {
      if (sections[i].getBoundingClientRect().top <= 86 || pageEnd) index = i;
    }
    if (pageEnd) {
      const anchor = sections.findIndex(s => "#" + s.id === location.hash && s.getBoundingClientRect().top >= 0);
      if (anchor >= 0) index = anchor;
    }
    if (index === selected) return;
    links[selected]?.removeAttribute("aria-current");
    selected = index;
    links[index]?.setAttribute("aria-current","location");
    current.textContent = links[index]?.textContent || "In this study";
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(highlight);
  }
  nav.classList.add("is-ready");
  toggle.hidden = false;
  window.addEventListener("scroll",schedule,{passive:true});
  window.addEventListener("resize",schedule);
  window.addEventListener("pageshow",schedule);
  window.addEventListener("hashchange",schedule);
  if ("ResizeObserver" in window) new ResizeObserver(schedule).observe(nav.parentElement);
  highlight();
})();
