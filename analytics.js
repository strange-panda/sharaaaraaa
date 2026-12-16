
const WORKER_URL =
  "https://sharaaaraaaa-analytics.thelordpabloescobar.workers.dev/visit";

fetch(WORKER_URL, {
  method: "POST",
  headers: {
    "Content-Type": "application/json"
  },
  body: JSON.stringify({
    page: window.location.pathname
  }),
  keepalive: true
}).catch(error => {
  console.error("Analytics error:", error);
});

