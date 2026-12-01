const { createHmac, randomUUID } = require("node:crypto");

const teamSizes = new Set(["1", "2–5", "6–15", "16–50", "51+"]);
const limits = { name: 100, firm: 140, role: 100, teamSize: 10, challenge: 2000, email: 254, phone: 40, meetingTime: 160 };
const success = "Thanks for your inquiry. We’ll be in touch.";
const unavailable = "We couldn’t send your request. Please try again or email ceo@lambtech.in.";

function reply(req, res, status, message) {
  res.setHeader("Cache-Control", "no-store");
  const ok = status === 200;
  if (req.headers.accept?.includes("application/json")) {
    return res.status(status).json({ ok, message });
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  return res.status(status).send(`<!doctype html><html lang="en-IN"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Early access | LambTech</title><link rel="stylesheet" href="/assets/site.css">
    <main class="wrap section"><h1>Early access</h1><p>${message}</p>
    <p><a href="/early-access.html#contact-form">Back to early access</a></p></main></html>`);
}

function validate(body) {
  const fields = {};
  for (const [key, limit] of Object.entries(limits)) {
    const value = typeof body[key] === "string" ? body[key].trim() : "";
    if (value.length > limit) return null;
    fields[key] = value;
  }
  if (
    body.consent !== "yes" ||
    body.website ||
    !fields.name ||
    (fields.teamSize && !teamSizes.has(fields.teamSize)) ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email)
  ) return null;
  return fields;
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return reply(req, res, 405, "Use the early-access form to send a request.");
  }
  if (req.headers["sec-fetch-site"] === "cross-site") {
    return reply(req, res, 403, "Use the early-access form to send a request.");
  }
  if (Number(req.headers["content-length"]) > 16384) {
    return reply(req, res, 413, "Please shorten your request and try again.");
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const fields = validate(body);
  if (!fields) return reply(req, res, 400, "Please check your details and confirm that we can contact you.");

  const endpoint = process.env.EARLY_ACCESS_SCRIPT_URL;
  const secret = process.env.EARLY_ACCESS_SECRET;
  if (!secret || !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(endpoint || "")) {
    return reply(req, res, 503, unavailable);
  }

  const requestId = typeof body.requestId === "string" && /^[0-9a-f-]{36}$/i.test(body.requestId)
    ? body.requestId : randomUUID();
  const payload = JSON.stringify({ requestId, time: Date.now(), fields });
  const signature = createHmac("sha256", secret).update(payload).digest("hex");

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ payload, signature }),
      signal: AbortSignal.timeout(12000),
    });
    if (response.ok && (await response.json()).ok === true) {
      return reply(req, res, 200, success);
    }
  } catch {
    // Keep lead details and upstream responses out of function logs.
  }
  return reply(req, res, 502, unavailable);
};
