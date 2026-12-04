const { createHash, createHmac, randomUUID } = require("node:crypto");

// Each request goes to two places, both optional and set up in Vercel:
//   - the LambTech Desk (the CRM's database): SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY,
//     ENQUIRY_INTAKE_SECRET. It appears under Enquiries in the Desk.
//   - the Google relay (Sheet + email to ceo@): EARLY_ACCESS_SCRIPT_URL, EARLY_ACCESS_SECRET.
// The visitor sees success when at least one of them accepted the request.
const DESK_TOPIC = "Early access";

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

  const [desk, relay] = await Promise.all([saveToDesk(req, fields), relayToGoogle(body, fields)]);
  if (desk === "off" && relay === "off") return reply(req, res, 503, unavailable);
  if (desk === "sent" || relay === "sent") return reply(req, res, 200, success);
  return reply(req, res, 502, unavailable);
};

// "off" when not configured, otherwise "sent" or "failed". Lead details and upstream
// responses are kept out of function logs.
async function relayToGoogle(body, fields) {
  const endpoint = process.env.EARLY_ACCESS_SCRIPT_URL;
  const secret = process.env.EARLY_ACCESS_SECRET;
  if (!secret || !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(endpoint || "")) return "off";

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
    return response.ok && (await response.json()).ok === true ? "sent" : "failed";
  } catch {
    return "failed";
  }
}

// Saves the request in the Desk through its one public database function, submit_enquiry.
// The intake secret stays on the server; the publishable key alone can do nothing. The
// database refuses a repeat of the same email within 10 minutes and more than 5 requests
// an hour from one visitor, identified only by a salted hash of their network address.
async function saveToDesk(req, fields) {
  const url = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  const secret = process.env.ENQUIRY_INTAKE_SECRET;
  if (!url || !key || !secret) return "off";

  const { page, meta } = pageAndTracking(req.headers.referer);
  meta.form = "early-access";
  if (fields.role) meta.role = fields.role;
  if (fields.meetingTime) meta.meeting_time = fields.meetingTime;
  const ipHash = createHash("sha256").update(clientAddress(req) + secret).digest("hex");

  try {
    const response = await fetch(`${url}/rest/v1/rpc/submit_enquiry`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: key },
      body: JSON.stringify({
        p_secret: secret,
        p_name: fields.name,
        p_email: fields.email,
        p_phone: fields.phone || null,
        p_topic: DESK_TOPIC,
        p_page: page,
        p_meta: meta,
        p_ip_hash: ipHash,
        p_company: fields.firm || null,
        p_team_size: fields.teamSize || null,
        p_message: fields.challenge || null,
      }),
      signal: AbortSignal.timeout(10000),
    });
    return response.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}

// The page the form was sent from, and any utm_* tags on it (outreach links carry them).
function pageAndTracking(referer) {
  const meta = {};
  try {
    const from = new URL(referer);
    for (const [name, value] of from.searchParams) {
      if (name.startsWith("utm_") && Object.keys(meta).length < 8) meta[name.slice(0, 40)] = value.slice(0, 120);
    }
    return { page: from.pathname.slice(0, 300) || "/", meta };
  } catch {
    return { page: "/", meta };
  }
}

function clientAddress(req) {
  const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return forwarded || String(req.headers["x-real-ip"] || "") || "unknown";
}
