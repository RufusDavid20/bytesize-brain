import { createHash } from "node:crypto";

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function confirmationPage(token) {
  const safeToken = token.replace(/[^a-f0-9]/gi, "");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Unsubscribe · ByteSize Brain</title></head>
<body style="margin:0;padding:32px 16px;background:#101018;color:#f8f7fb;font:16px/1.6 Arial,sans-serif">
<main style="max-width:520px;margin:8vh auto;padding:28px;background:#191923;border:1px solid #333342;border-radius:16px">
<p style="color:#ff4056;font-weight:bold;letter-spacing:2px">BYTESIZE BRAIN</p><h1>Unsubscribe from the briefing?</h1>
<p>We're sorry to see you go. Confirm below and we’ll stop sending newsletter emails to this address.</p>
<form method="post" action="/api/unsubscribe"><input type="hidden" name="token" value="${safeToken}"><button style="padding:12px 18px;border:0;border-radius:8px;background:#ff4056;color:#fff;font-weight:bold;cursor:pointer">Confirm unsubscribe</button></form>
</main></body></html>`;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const token = String(req.method === "POST" ? (req.body?.token || req.query?.token || "") : (req.query?.token || ""));
  if (!/^[a-f0-9]{64}$/i.test(token)) {
    return res.status(400).send("Invalid unsubscribe link.");
  }

  if (req.method === "GET") {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.status(200).send(confirmationPage(token));
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).send("Method not allowed.");
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!supabaseUrl || !publishableKey || !anonKey) {
    return res.status(503).send("Unsubscribe is temporarily unavailable. Please try again later.");
  }

  try {
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/unsubscribe_newsletter`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: publishableKey,
        Authorization: `Bearer ${anonKey}`
      },
      body: JSON.stringify({ token_hash: sha256(token) })
    });
    if (!response.ok) {
      console.error("Newsletter unsubscribe failed with Supabase status:", response.status);
      return res.status(500).send("We couldn't process your request. Please try again later.");
    }
    const changed = await response.json();
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.status(200).send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Unsubscribed · ByteSize Brain</title></head><body style="margin:0;padding:32px 16px;background:#101018;color:#f8f7fb;font:16px/1.6 Arial,sans-serif"><main style="max-width:520px;margin:8vh auto;padding:28px;background:#191923;border:1px solid #333342;border-radius:16px"><h1>${changed ? "You're unsubscribed." : "You're already unsubscribed."}</h1><p>We won't send you ByteSize Brain newsletter emails anymore.</p><a style="color:#ff8b98" href="https://www.bytesizebrain.in/">Back to ByteSize Brain</a></main></body></html>`);
  } catch {
    console.error("Newsletter unsubscribe request failed.");
    return res.status(502).send("Unsubscribe is temporarily unavailable. Please try again later.");
  }
}
