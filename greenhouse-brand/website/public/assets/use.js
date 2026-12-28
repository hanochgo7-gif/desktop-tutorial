/* The net house in action: one picture, four states, two points of view.
   The still is always there; a clip only plays over it, starts and ends on the same picture, and can be stopped. */
(function () {
  "use strict";
  var root = document.getElementById("use"); if (!root) return;
  root.classList.add("js");
  var all = function (q) { return [].slice.call(root.querySelectorAll(q)); };
  var stage = root.querySelector(".use-stage"), pics = all(".use-pic"), tabs = all('[role="tab"]'), panels = all(".use-panel"), views = all(".use-views button"), play = root.querySelector(".use-play");
  var calm = window.matchMedia("(prefers-reduced-motion: reduce)"), vids = {}, state = "summer", view = "in", cur = null, stopped = calm.matches, seen = false, timer = 0;
  // inside, hail: the net opens and the hail drops, once; inside, winter: the net folds once and stays folded; all the others are loops
  var ONCE = { "in-hail": 1, "in-winter": 1 };
  function src() { return root.getAttribute("data-" + view + "-" + state); }

  function video() {
    var s = view + "-" + state;
    if (vids[s] || !src()) return vids[s];
    var v = document.createElement("video"), save = navigator.connection && navigator.connection.saveData;
    if (save) return null;
    v.muted = true; v.playsInline = true; v.setAttribute("playsinline", ""); v.setAttribute("muted", ""); v.setAttribute("aria-hidden", "true"); v.tabIndex = -1; v.preload = "auto";
    v.src = src().replace("{w}", stage.clientWidth * Math.min(window.devicePixelRatio || 1, 2) > 1100 ? "1600" : "960");
    v.loop = !ONCE[s];
    v.addEventListener("ended", function () { label(); });
    v.addEventListener("playing", function () { if (cur !== v) return;
      if (!v.classList.contains("on")) { v.classList.add("on"); clearTimeout(timer); timer = setTimeout(paint, 400); }  // the still changes underneath, once the clip covers it
      label();
    });
    v.addEventListener("pause", label);
    stage.insertBefore(v, stage.querySelector(".use-views")); vids[s] = v; return v;
  }
  function label() {
    var on = cur && !cur.paused && !cur.ended;
    play.hidden = !src();
    play.classList.toggle("paused", !on);
    play.lastElementChild.textContent = on ? root.dataset.pause : root.dataset.play;
  }
  function start(again) {
    var v = video();
    if (!v) { label(); return; }
    stage.insertBefore(v, stage.querySelector(".use-views")); cur = v; if (again || v.ended) v.currentTime = 0;
    var p = v.play(); if (p) p.catch(function () { if (cur === v) { paint(); label(); } });
    label();
  }
  // the still of the current state; clips of other states go away
  function paint() {
    clearTimeout(timer);
    pics.forEach(function (p) {
      var on = p.dataset.state === state && p.dataset.view === view, im = p.querySelector("img");
      if (p.dataset.view === view) im.loading = "eager";
      p.classList.toggle("on", on); im.setAttribute("aria-hidden", on ? "false" : "true");
    });
    Object.keys(vids).forEach(function (k) { if (vids[k] !== cur) { vids[k].classList.remove("on"); vids[k].pause(); } });
  }
  function show(first) {
    if (cur) cur.pause();
    cur = null;
    tabs.forEach(function (t) { var on = t.dataset.state === state; t.setAttribute("aria-selected", on ? "true" : "false"); t.tabIndex = on ? 0 : -1; });
    panels.forEach(function (p) { p.hidden = p.id !== "use-p-" + state; });
    views.forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.view === view ? "true" : "false"); });
    if (!first && !stopped) start(true); else label();
    if (cur) { clearTimeout(timer); timer = setTimeout(paint, 1200); } else paint();  // slow line: the still is shown without waiting for the clip
  }
  // the picture runs below the screen: bring the buttons up to the header so that the ground is in view too
  function reveal() {
    var over = stage.getBoundingClientRect().bottom - window.innerHeight, up = root.getBoundingClientRect().top - (document.querySelector("header") || root).offsetHeight;
    if (over > 24 && up > 24) window.scrollBy({ top: Math.min(over + 8, up), behavior: calm.matches ? "auto" : "smooth" });
  }
  tabs.forEach(function (t, i) {
    t.addEventListener("click", function () { reveal(); if (state !== t.dataset.state) { state = t.dataset.state; show(); } else if (!stopped) start(true); });
    t.addEventListener("keydown", function (e) {
      var rtl = document.documentElement.dir === "rtl", d = e.key === "ArrowRight" ? (rtl ? -1 : 1) : e.key === "ArrowLeft" ? (rtl ? 1 : -1) : 0;
      var n = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : d ? (i + d + tabs.length) % tabs.length : -1;
      if (n >= 0) { e.preventDefault(); tabs[n].focus(); }
    });
  });
  views.forEach(function (b) { b.addEventListener("click", function () { if (view !== b.dataset.view) { view = b.dataset.view; show(); } }); });
  play.addEventListener("click", function () {
    if (cur && !cur.paused && !cur.ended) { stopped = true; cur.pause(); } else { stopped = false; start(!cur || cur.ended); }
  });
  // near the stage: fetch the other inside pictures; out of sight: hold the clip
  if ("IntersectionObserver" in window) new IntersectionObserver(function (es) {
    if (es[0].isIntersecting) {
      if (!seen) { seen = true; pics.forEach(function (p) { if (p.dataset.view === "in") p.querySelector("img").loading = "eager"; }); }
      if (!cur && !stopped) start(true);
      else if (cur && cur.paused && !cur.ended && !stopped) cur.play().catch(function () {});
    } else if (cur) cur.pause();
  }, { threshold: .15 }).observe(stage);
  show(true);
})();
