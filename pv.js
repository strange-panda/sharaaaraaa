/*
 * pv.js  -  page view tracker for sharaaaraaa.in
 *
 * Replaces the old analytics.js. Contains NO secrets.
 * (The file is deliberately NOT called analytics.js: that name is on many
 *  ad-blocker lists, so some browsers never downloaded the old script.)
 *
 * What it does on every page load:
 *   1. Creates a new random visit_id for this page view.
 *   2. POSTs {visit_id, page, referrer, age_ms} to the Worker using
 *      fetch(... keepalive) with Content-Type text/plain. That content type is
 *      "CORS-safelisted", so the browser sends NO preflight (OPTIONS) request.
 *   3. If delivery fails, tries navigator.sendBeacon, and saves the visit in
 *      localStorage so it is re-sent on the visitor's next page load.
 *      The Worker ignores duplicate visit_ids, so retries are always safe.
 */
(function () {
  "use strict";

  if (window.__pvInit) return;
  window.__pvInit = true;

  // ---- settings ---------------------------------------------------------
  // Endpoints are tried in order. "/t/hit" is the same-domain Worker route
  // (needs routes yourdomain/t/* in Cloudflare); workers.dev is the fallback.
  var ENDPOINTS = [
    "/t/hit",
    "https://sharaaaraaaa-analytics.thelordpabloescobar.workers.dev/hit"
  ];
  var QUEUE_KEY = "pv_queue_v1";
  var IGNORE_KEY = "pv_ignore";      // run  localStorage.pv_ignore="1"  to skip your own visits
  var MAX_QUEUE = 25;
  var MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
  // ------------------------------------------------------------------------

  // Never count local development or opted-out browsers.
  var host = location.hostname;
  if (location.protocol === "file:" || host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0") return;

  // ---- tiny localStorage wrapper (never throws) ----
  var store = {
    get: function (k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { window.localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  };
  if (store.get(IGNORE_KEY) === "1") return;

  function newId() {
    try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
    try {
      var b = new Uint8Array(16);
      crypto.getRandomValues(b);
      return Array.prototype.map.call(b, function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
    } catch (e) {}
    return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  }

  function readQueue() {
    try {
      var q = JSON.parse(store.get(QUEUE_KEY) || "[]");
      return Array.isArray(q) ? q : [];
    } catch (e) { return []; }
  }
  function writeQueue(q) { store.set(QUEUE_KEY, JSON.stringify(q.slice(-MAX_QUEUE))); }
  function enqueue(item) {
    var q = readQueue();
    for (var i = 0; i < q.length; i++) if (q[i].visit_id === item.visit_id) return;
    q.push(item);
    writeQueue(q);
  }

  function wire(item) {
    return {
      visit_id: item.visit_id,
      page: item.page,
      referrer: item.referrer,
      age_ms: Math.max(0, Date.now() - item.t0)
    };
  }

  // Resolves to "ok", "drop" (server says the data is bad: never retry) or "retry".
  function postOne(url, body) {
    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body: body,
      keepalive: true,
      credentials: "omit",
      mode: "cors",
      cache: "no-store"
    }).then(function (r) {
      // The Worker always answers in JSON. Anything else came from the web
      // host or a filter, so try the next endpoint.
      if ((r.headers.get("Content-Type") || "").indexOf("application/json") === -1) return "fail";
      if (r.ok) return "ok";
      if (r.status === 400 || r.status === 403 || r.status === 413) return "drop";
      return "fail";
    }, function () { return "fail"; });
  }

  function post(item) {
    // (deliver() and flushQueue() already make sure fetch and Promise exist)
    var body = JSON.stringify(wire(item));
    var i = 0;
    function next() {
      if (i >= ENDPOINTS.length) return Promise.resolve("retry");
      return postOne(ENDPOINTS[i++], body).then(function (res) {
        return res === "fail" ? next() : res;
      });
    }
    return next();
  }

  function beacon(item) {
    try {
      return !!(navigator.sendBeacon && navigator.sendBeacon(ENDPOINTS[0], JSON.stringify(wire(item))));
    } catch (e) { return false; }
  }

  function deliver(item) {
    if (typeof Promise === "undefined" || typeof fetch !== "function") {
      if (!beacon(item)) enqueue(item);
      return;
    }
    post(item).then(function (res) {
      if (res === "retry") {
        beacon(item);   // best effort; cannot confirm, so we also queue
        enqueue(item);
      }
    });
  }

  function flushQueue() {
    if (typeof Promise === "undefined" || typeof fetch !== "function") return;
    var q = readQueue();
    if (!q.length) return;
    writeQueue([]);
    var now = Date.now();
    var chain = Promise.resolve();
    q.forEach(function (item) {
      if (now - item.t0 > MAX_AGE_MS) return;
      chain = chain.then(function () {
        return post(item).then(function (res) { if (res === "retry") enqueue(item); });
      });
    });
  }

  function track() {
    deliver({
      visit_id: newId(),
      page: location.pathname || "/",
      referrer: (document.referrer || "").slice(0, 500),
      t0: Date.now()
    });
  }

  function start() {
    track();
    setTimeout(flushQueue, 1500);
  }

  // Chrome may "prerender" a page before the visitor opens it. Count only real views.
  if (document.prerendering) {
    var onReal = function () {
      document.removeEventListener("prerenderingchange", onReal);
      start();
    };
    document.addEventListener("prerenderingchange", onReal);
  } else {
    start();
  }

  // Back/forward cache: page restored without reloading counts as a new view.
  window.addEventListener("pageshow", function (e) { if (e.persisted) track(); });
  window.addEventListener("online", flushQueue);
})();
