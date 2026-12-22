import { createHash, randomBytes } from "node:crypto";

const emailPattern = /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/;

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function welcomeEmailHtml(unsubscribeUrl) {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#101018;color:#f8f7fb;font-family:Arial,Helvetica,sans-serif;line-height:1.6">
  <div style="max-width:600px;margin:32px auto;padding:32px 24px;background:#191923;border:1px solid #333342;border-radius:18px">
    <p style="margin:0 0 10px;color:#ff4056;font-size:12px;font-weight:bold;letter-spacing:2px">WELCOME TO THE BRIEFING</p>
    <h1 style="margin:0 0 18px;font-size:32px;line-height:1.15">Welcome to ByteSize Brain! 🧠</h1>
    <p>Hey there,</p>
    <p>Thanks for joining us. Bit and Bytes are excited to help you spot online traps, build smarter digital habits, and stay one step ahead of scammers.</p>
    <div style="margin:24px 0;padding:20px;background:#101018;border-left:4px solid #ff4056;border-radius:8px">
      <p style="margin:0 0 8px;color:#ff4056;font-weight:bold">YOUR FIRST BYTE-SIZED TIP</p>
      <p style="margin:0"><strong>Never share your OTP, UPI PIN, password, or screen access</strong> with someone who calls or messages you—even if they claim to be customer support.</p>
    </div>
    <p>Ready for your first mission?</p>
    <p><a href="https://www.bytesizebrain.in/episode-002.html" style="display:inline-block;padding:12px 18px;background:#ff4056;color:#fff;text-decoration:none;font-weight:bold;border-radius:8px">Read Episode 002: The Fake Customer Care Trap →</a></p>
    <p style="margin-top:28px">Think sharp. Click smart.<br><strong>Bit &amp; Bytes</strong><br>ByteSize Brain</p>
    <hr style="border:0;border-top:1px solid #333342;margin:28px 0">
    <p style="font-size:12px;color:#b9b7c8">You're receiving this because you subscribed to ByteSize Brain. <a href="${unsubscribeUrl}" style="color:#ff8b98">Unsubscribe</a> at any time.</p>
  </div>
</body>
</html>`;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const body = req.body || {};
  if (typeof body.website === "string" && body.website.trim()) {
    return res.status(200).json({ ok: true });
  }

  const email = String(body.email || "").trim().toLowerCase();
  if (email.length > 254 || !emailPattern.test(email)) {
    return res.status(400).json({ error: "Please enter a valid email address." });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!supabaseUrl || !publishableKey || !anonKey) {
    return res.status(503).json({ error: "Subscriptions aren't connected yet. Please try again later." });
  }

  try {
    const unsubscribeToken = randomBytes(32).toString("hex");
    const insertResponse = await fetch(`${supabaseUrl}/rest/v1/newsletter_subscribers`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: publishableKey,
        Authorization: `Bearer ${anonKey}`,
        Prefer: "return=minimal"
      },
      body: JSON.stringify({
        email,
        source: "website",
        unsubscribe_token_hash: sha256(unsubscribeToken)
      })
    });

    if (insertResponse.status === 409) {
      return res.status(200).json({ ok: true, alreadySubscribed: true, welcomeEmailSent: false });
    }

    if (!insertResponse.ok) {
      console.error("Newsletter signup failed with Supabase status:", insertResponse.status);
      return res.status(500).json({ error: "We couldn't save your subscription. Please try again shortly." });
    }

    let welcomeEmailSent = false;
    const resendApiKey = process.env.RESEND_API_KEY;
    if (resendApiKey) {
      const unsubscribeUrl = `https://www.bytesizebrain.in/api/unsubscribe?token=${unsubscribeToken}`;
      try {
        const emailResponse = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            "Content-Type": "application/json",
            "Idempotency-Key": `welcome-${sha256(email)}`
          },
          body: JSON.stringify({
            from: "ByteSize Brain <hello@bytesizebrain.in>",
            to: [email],
            subject: "Welcome to ByteSize Brain! 🧠",
            html: welcomeEmailHtml(unsubscribeUrl),
            text: "Welcome to ByteSize Brain! Thanks for joining Bit and Bytes. Your first safety tip: never share your OTP, UPI PIN, password, or screen access with someone who contacts you claiming to be support. Read Episode 002: https://www.bytesizebrain.in/episode-002.html. Unsubscribe: " + unsubscribeUrl,
            headers: {
              "List-Unsubscribe": `<${unsubscribeUrl}>`,
              "List-Unsubscribe-Post": "List-Unsubscribe=One-Click"
            }
          })
        });
        if (emailResponse.ok) {
          welcomeEmailSent = true;
        } else {
          console.error("Welcome email failed with Resend status:", emailResponse.status);
        }
      } catch {
        console.error("Welcome email request failed.");
      }
    } else {
      console.error("Welcome email skipped: RESEND_API_KEY is not configured.");
    }

    return res.status(200).json({ ok: true, alreadySubscribed: false, welcomeEmailSent });
  } catch {
    console.error("Newsletter signup request failed.");
    return res.status(502).json({ error: "The subscription service is temporarily unavailable. Please try again." });
  }
}
