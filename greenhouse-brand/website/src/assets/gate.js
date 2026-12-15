/* The entry screen on the home page (Hanoch, 15 Dec 2026): browsers block sound until the visitor touches the page,
   so a fresh visit opens on a screen whose button starts the music and the film together. Runs before the page
   paints (no flash); skipped inside the site editor, for automated browsers, for a visitor who turned the music
   off, and when arriving from another page of this site. ?gate=1 forces it (for testing). */
(function () {
  try {
    var force = /[?&]gate=1(&|$)/.test(location.search);
    if (!force) {
      if (window.self !== window.top || navigator.webdriver) return;
      if (localStorage.getItem("miftah-music") === "off") return;
      if (document.referrer && new URL(document.referrer).host === location.host) return;
    }
    document.documentElement.classList.add("gate-on");
  } catch (e) {}
})();
