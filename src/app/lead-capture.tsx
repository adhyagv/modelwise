"use client";

import { useState, type FormEvent } from "react";

type Interest = "savings-alert" | "meterline-review" | "general";

export default function LeadCapture({ interest, title, description, buttonLabel }: {
  interest: Interest;
  title: string;
  description: string;
  buttonLabel: string;
}) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setStatus("");
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      const response = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: data.get("email"),
          company: data.get("company"),
          role: data.get("role"),
          spendBand: data.get("spendBand"),
          interest,
          website: data.get("website"),
        }),
      });
      const body = await response.json().catch(() => ({})) as { error?: string; notification?: string };
      if (!response.ok) {
        const message = body.error || "Could not submit your request.";
        if (response.status === 503 && /not configured/i.test(message)) {
          setStatus("Lead capture is in demo mode: nothing was stored or emailed. The site owner must configure Supabase and Resend before collecting leads.");
        } else {
          throw new Error(message);
        }
      } else {
        setStatus(body.notification === "sent"
          ? "Thanks — your request was saved and the team was notified."
          : "Thanks — your request was saved. Email notifications may not be configured yet.");
        form.reset();
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not submit your request.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="lead-capture" aria-labelledby="lead-capture-title">
      <div>
        <p className="eyebrow">NEXT STEP</p>
        <h3 id="lead-capture-title">{title}</h3>
        <p>{description}</p>
      </div>
      <form onSubmit={submit}>
        <label>Email address<input name="email" type="email" autoComplete="email" maxLength={254} placeholder="you@company.com" required /></label>
        <div className="lead-fields">
          <label>Company (optional)<input name="company" maxLength={120} autoComplete="organization" placeholder="Company name" /></label>
          <label>Role (optional)<input name="role" maxLength={80} placeholder="Engineering lead, founder…" /></label>
        </div>
        <label>Monthly LLM API spend
          <select name="spendBand" defaultValue="not-sure">
            <option value="not-sure">Not sure</option><option value="under-100">Under $100</option><option value="100-500">$100–$500</option><option value="500-1000">$500–$1,000</option><option value="1000-5000">$1,000–$5,000</option><option value="over-5000">Over $5,000</option>
          </select>
        </label>
        <label className="honeypot" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
        <button className="secondary-button" type="submit" disabled={busy}>{busy ? "Submitting…" : buttonLabel}</button>
        {status && <p className="field-help" role="status">{status}</p>}
      </form>
    </section>
  );
}
