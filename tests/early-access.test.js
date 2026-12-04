// Tests for api/early-access.js. Run: node --test tests/early-access.test.js
// Network calls are replaced by a fake fetch; nothing leaves this machine.
const test = require("node:test");
const assert = require("node:assert/strict");

const handler = require("../api/early-access.js");

const DESK = {
  SUPABASE_URL: "https://desk.example.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  ENQUIRY_INTAKE_SECRET: "intake-secret-for-tests",
};
const RELAY = {
  EARLY_ACCESS_SCRIPT_URL: "https://script.google.com/macros/s/AKfyTEST/exec",
  EARLY_ACCESS_SECRET: "relay-secret-for-tests",
};
const ALL_VARS = [...Object.keys(DESK), ...Object.keys(RELAY)];

const FORM = {
  name: "Priya Sharma",
  firm: "Sharma & Co.",
  email: "priya@sharma.in",
  teamSize: "6–15",
  challenge: "GSTR-2B matching eats two days a month.",
  consent: "yes",
  website: "",
  requestId: "0f8b6c1e-2d3a-4b5c-8d9e-0a1b2c3d4e5f",
};

function request(body = FORM, headers = {}) {
  return {
    method: "POST",
    body,
    headers: {
      accept: "application/json",
      "content-length": "300",
      referer: "https://www.lambtech.in/early-access.html?utm_source=outreach",
      "x-forwarded-for": "203.0.113.7, 10.0.0.1",
      ...headers,
    },
  };
}

function response() {
  const res = { statusCode: 0, body: undefined, headers: {} };
  res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v; };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; return res; };
  res.send = (body) => { res.body = body; return res; };
  return res;
}

// answers: { desk: status | "throw", relay: { ok } | status | "throw" }
function fakeFetch(answers) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    const which = String(url).includes("supabase") ? "desk" : "relay";
    const answer = answers[which];
    if (answer === "throw") throw new Error("network down");
    if (which === "desk") {
      return { ok: answer >= 200 && answer < 300, status: answer, json: async () => ({ message: "invalid_enquiry: name" }) };
    }
    if (typeof answer === "number") return { ok: false, status: answer, json: async () => ({ ok: false }) };
    return { ok: true, status: 200, json: async () => answer };
  };
  return { fetch, calls };
}

async function run({ env = {}, answers = {}, body, headers } = {}) {
  const saved = Object.fromEntries(ALL_VARS.map((k) => [k, process.env[k]]));
  const savedFetch = global.fetch;
  for (const k of ALL_VARS) delete process.env[k];
  Object.assign(process.env, env);
  const fake = fakeFetch(answers);
  global.fetch = fake.fetch;
  try {
    const res = response();
    await handler(request(body, headers), res);
    return { res, calls: fake.calls };
  } finally {
    global.fetch = savedFetch;
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

test("with nothing configured it answers 503, as before", async () => {
  const { res, calls } = await run();
  assert.equal(res.statusCode, 503);
  assert.equal(calls.length, 0);
});

test("with only the Google relay configured it behaves as before", async () => {
  const { res, calls } = await run({ env: RELAY, answers: { relay: { ok: true } } });
  assert.equal(res.statusCode, 200);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /script\.google\.com/);
});

test("with the Desk configured it saves the request through submit_enquiry", async () => {
  const { res, calls } = await run({ env: DESK, answers: { desk: 204 } });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.ok, true);
  assert.equal(calls.length, 1);
  const call = calls[0];
  assert.equal(call.url, "https://desk.example.supabase.co/rest/v1/rpc/submit_enquiry");
  assert.equal(call.init.method, "POST");
  assert.equal(call.init.headers.apikey, "sb_publishable_test");
  const sent = JSON.parse(call.init.body);
  assert.equal(sent.p_secret, "intake-secret-for-tests");
  assert.equal(sent.p_name, "Priya Sharma");
  assert.equal(sent.p_email, "priya@sharma.in");
  assert.equal(sent.p_phone, null);
  assert.equal(sent.p_company, "Sharma & Co.");
  assert.equal(sent.p_team_size, "6–15");
  assert.equal(sent.p_message, "GSTR-2B matching eats two days a month.");
  assert.equal(sent.p_topic, "Early access");
  assert.equal(sent.p_page, "/early-access.html");
  assert.equal(sent.p_meta.utm_source, "outreach");
  assert.match(sent.p_ip_hash, /^[0-9a-f]{64}$/);
  assert.ok(!call.init.body.includes("203.0.113.7"), "the raw IP address is never sent");
});

test("the IP hash is salted and stable for the same visitor", async () => {
  const first = await run({ env: DESK, answers: { desk: 204 } });
  const second = await run({ env: DESK, answers: { desk: 204 } });
  const hash = (r) => JSON.parse(r.calls[0].init.body).p_ip_hash;
  assert.equal(hash(first), hash(second));
});

test("optional fields the form may add later travel in meta", async () => {
  const { calls } = await run({
    env: DESK,
    answers: { desk: 204 },
    body: { ...FORM, role: "Partner", meetingTime: "Tue afternoon", phone: "+91 98765 43210" },
  });
  const sent = JSON.parse(calls[0].init.body);
  assert.equal(sent.p_phone, "+91 98765 43210");
  assert.equal(sent.p_meta.role, "Partner");
  assert.equal(sent.p_meta.meeting_time, "Tue afternoon");
});

test("with both configured, both are called", async () => {
  const { res, calls } = await run({ env: { ...DESK, ...RELAY }, answers: { desk: 204, relay: { ok: true } } });
  assert.equal(res.statusCode, 200);
  assert.equal(calls.length, 2);
});

test("the Desk failing is fine when the relay delivered", async () => {
  const { res } = await run({ env: { ...DESK, ...RELAY }, answers: { desk: 500, relay: { ok: true } } });
  assert.equal(res.statusCode, 200);
});

test("the relay failing is fine when the Desk saved it", async () => {
  const { res } = await run({ env: { ...DESK, ...RELAY }, answers: { desk: 204, relay: "throw" } });
  assert.equal(res.statusCode, 200);
});

test("both failing answers 502 so the page offers the email draft", async () => {
  const { res } = await run({ env: { ...DESK, ...RELAY }, answers: { desk: "throw", relay: { ok: false } } });
  assert.equal(res.statusCode, 502);
});

test("the Desk alone failing answers 502", async () => {
  const { res } = await run({ env: DESK, answers: { desk: 400 } });
  assert.equal(res.statusCode, 502);
});

test("a bot that fills the hidden field is refused before anything is sent", async () => {
  const { res, calls } = await run({ env: { ...DESK, ...RELAY }, body: { ...FORM, website: "spam.example" } });
  assert.equal(res.statusCode, 400);
  assert.equal(calls.length, 0);
});
