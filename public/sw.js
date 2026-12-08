// Network only: payment status must never come from a cache
self.addEventListener("fetch", () => {});
