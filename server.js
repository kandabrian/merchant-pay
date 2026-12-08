import express from "express";
import crypto from "crypto";
import { requestPayment, getPayment } from "./mpesa.js";

const { WEBHOOK_SECRET, VUMBUA_URL, VUMBUA_API_KEY, PORT = 3000 } = process.env;
if (!VUMBUA_URL || !VUMBUA_API_KEY)
  throw new Error("Set VUMBUA_URL and VUMBUA_API_KEY");

const app = express();
app.set("trust proxy", 1);

const same = (a, b) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// Webhook comes first: the signature needs the raw bytes
app.post("/webhooks/payments", express.raw({ type: "*/*" }), (req, res) => {
  if (!WEBHOOK_SECRET || !Buffer.isBuffer(req.body)) return res.sendStatus(400);
  const expected = "sha256=" +
    crypto.createHmac("sha256", WEBHOOK_SECRET).update(req.body).digest("hex");
  if (!same(expected, req.get("X-Webhook-Signature") || "")) return res.sendStatus(401);
  try {
    const { event, reference } = JSON.parse(req.body);
    console.log("webhook", event, reference); // update orders here (must be safe to repeat)
    res.sendStatus(200);
  } catch {
    res.sendStatus(400);
  }
});

app.use(express.json());
app.use(express.static("public"));

// Light abuse limit: 5 payment requests a minute per address
const hits = new Map();
app.post("/api/pay", (req, res, next) => {
  const now = Date.now();
  const recent = (hits.get(req.ip) || []).filter((t) => now - t < 60000);
  if (recent.length >= 5) return res.status(429).json({ error: "rate_limited" });
  hits.set(req.ip, [...recent, now]);
  next();
});

app.post("/api/pay", async (req, res) => {
  const phone = String(req.body?.phone || "").replace(/[\s-]/g, "").replace(/^\+/, "");
  const amount = Number(req.body?.amount);
  if (!/^(0|254)[17]\d{8}$/.test(phone)) return res.status(400).json({ error: "invalid_phone" });
  if (!Number.isInteger(amount) || amount < 1) return res.status(400).json({ error: "invalid_amount" });

  const reference = `POS-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
  try {
    const r = await requestPayment(amount, phone, reference);
    if (r.status >= 400 && r.status < 500)
      return res.status(r.status).json({ error: r.body.error || r.body.code || "rejected" });
    res.status(202).json({ reference, status: r.status < 300 ? "PENDING" : "UNKNOWN" });
  } catch {
    // The prompt may still have been sent, so let the screen check this reference
    res.status(202).json({ reference, status: "UNKNOWN" });
  }
});

app.get("/api/status/:reference", async (req, res) => {
  try {
    const r = await getPayment(req.params.reference);
    const status = r.body.status || r.body.data?.status;
    res.json({ status: r.status === 200 && status ? status : "UNKNOWN" });
  } catch {
    res.json({ status: "UNKNOWN" });
  }
});

if (!process.env.VERCEL) app.listen(PORT, () => console.log(`http://localhost:${PORT}`));
export default app;