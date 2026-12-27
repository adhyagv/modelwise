"use client";

import { useState } from "react";

function makePortableReportUrl(report: Record<string, unknown>): string {
  const bytes = new TextEncoder().encode(JSON.stringify(report));
  let binary = "";
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index]);
  }
  const token = btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  return `${window.location.origin}/reports/share-${token}`;
}

export default function ShareReportButton({ report }: { report: Record<string, unknown> }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [url, setUrl] = useState("");

  async function create() {
    setBusy(true);
    setMessage("");
    setUrl("");
    try {
      const response = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(report),
      });
      const body = await response.json().catch(() => ({})) as { url?: string; error?: string };
      let reportUrl = body.url;
      let portable = false;

      // Supabase-backed reports are persistent when configured. If it is not
      // configured (or temporarily unavailable), offer a self-contained link
      // instead of leaving the visible share button unusable.
      if (!response.ok && (response.status === 502 || response.status === 503)) {
        reportUrl = makePortableReportUrl(report);
        portable = true;
      } else if (!response.ok || !reportUrl) {
        throw new Error(body.error || "Could not create a public report.");
      }

      if (!reportUrl) throw new Error("Could not create a public report.");
      setUrl(reportUrl);
      setMessage(portable
        ? "Portable report link created. Anyone with this link can view the cost summary; it is not stored or revocable."
        : "Public report created. Anyone with the link can view this cost summary.");
      try {
        await navigator.clipboard.writeText(reportUrl);
        setMessage(portable
          ? "Portable report link created and copied. It is not stored or revocable."
          : "Public report link created and copied.");
      } catch {
        // The URL remains selectable below when clipboard permission is denied.
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not create report.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="share-report">
      <button className="secondary-button" type="button" onClick={create} disabled={busy}>
        {busy ? "Creating report…" : "Create shareable report"}
      </button>
      {message && <p className="field-help" role="status">{message}</p>}
      {url && <p className="share-url"><a href={url} target="_blank" rel="noreferrer">{url}</a></p>}
    </div>
  );
}
