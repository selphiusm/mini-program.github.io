/* 期末复习小程序：离线缓存（网络优先，离线回退缓存） */
const CACHE = "review-mini-v7-2026-12-27";
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./tokens.css",
  "./components.css",
  "./assets/style.css",
  "./assets/core.js",
  "./assets/app.js",
  "./assets/icon-180.png",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./data/水生生物学.js",
  "./data/生物化学.js",
  "./data/鱼类学.js",
  "./data/有机化学.js",
  "./data/水生生物学-试题库.js",
  "./data/生物化学-例题.js",
  "./data/生物化学-作业.js",
  "./data/鱼类学-作业.js",
  "./data/鱼类学-题库.js",
  "./data/有机化学-命名题.js",
  "./data/有机化学-补充.js",
  "./data/往年例题.js",
  "./assets/img/fish-hw/hw1-external.png",
  "./assets/img/fish-hw/hw1-internal.png",
  "./assets/img/fish-hw/hw2-lower-jaw.png",
  "./assets/img/fish-hw/hw2-caudal.png",
  "./assets/img/fish-hw/hw3-digestive.png",
  "./assets/img/fish-hw/hw4-hair-cell.png",
  "./assets/img/fish-hw/hw4-inner-ear.png",
  "./assets/img/fish-hw/hw5-countercurrent.png",
  "./assets/img/fish-hw/hw5-energy.png",
  "./assets/img/fish-hw/hw6-endocrine.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200 && response.type === "basic") {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request).then((cached) => {
        if (cached) return cached;
        if (event.request.mode === "navigate") return caches.match("./index.html");
        return Response.error();
      }))
  );
});
