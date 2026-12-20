/* Page behaviour: pill nav highlight, reveals */
(function () {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- pill nav: orange marker slides to the section you're in ---------- */
  const nav = document.querySelector(".pill-nav");
  const marker = nav.querySelector(".pill-nav-marker");
  const links = [...nav.querySelectorAll("a[data-section]")];
  const sections = links.map((a) => document.getElementById(a.dataset.section));

  function moveMarker(link) {
    links.forEach((a) => a.classList.toggle("active", a === link));
    if (!link) { marker.style.opacity = 0; return; }
    marker.style.opacity = 1;
    marker.style.width = link.offsetWidth + "px";
    marker.style.transform = `translateX(${link.offsetLeft}px)`;
  }

  // The highlighted link is the last section whose heading has reached the middle of the screen.
  // (Headings, not section boxes: Experience starts behind the hero, so its box would light up too early.)
  // Contact has the orange "Get in touch" button instead, so nothing is highlighted there.
  const contact = document.getElementById("contact");
  function onScroll() {
    // on phones the headings sit below the scene, so the line is a bit lower
    const mid = window.innerHeight * (window.innerWidth < 900 ? 0.62 : 0.45);
    let current = null;
    sections.forEach((s, i) => {
      if (s && s.getBoundingClientRect().top <= mid) current = links[i];
    });
    if (links[0] && !current) current = links[0]; // very top of the page: Hello
    const inContact = contact && contact.getBoundingClientRect().top <= mid;
    if (inContact) current = null;
    moveMarker(current);
    syncAddress(inContact ? "#contact" : current && current !== links[0] ? current.getAttribute("href") : "");
  }

  // Keep the address bar in step with where you are, also when you scroll by hand:
  // Hello = the plain page address, otherwise #experience / #project / #contact.
  // replaceState, so scrolling doesn't fill up the Back button history.
  let shownHash = location.hash;
  function syncAddress(hash) {
    if (hash === shownHash) return;
    shownHash = hash;
    history.replaceState(null, "", location.pathname + location.search + hash);
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  onScroll();

  // Hello is the home page: go back to the top and keep the address clean (no "#hello")
  const home = links[0];
  if (home) home.addEventListener("click", (e) => {
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
    history.replaceState(null, "", location.pathname + location.search);
  });
  if (location.hash === "#hello") history.replaceState(null, "", location.pathname + location.search);

  /* ---------- gentle reveal on scroll ---------- */
  const revealEls = document.querySelectorAll(".job, .chips, .heading-wrap, .project, .contact-copy, .contact-art");
  if (!reduceMotion) {
    revealEls.forEach((el, i) => { el.classList.add("reveal"); el.style.transitionDelay = `${(i % 3) * 0.08}s`; });
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
    }, { threshold: 0.15 });
    revealEls.forEach((el) => io.observe(el));
  }

  document.getElementById("year").textContent = new Date().getFullYear();
})();
