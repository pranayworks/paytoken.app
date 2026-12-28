"use client";
import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

// A crash inside the dashboard shows this (with a Reload button) instead of an empty page, and is reported to Sentry.
export default function DashboardError({ error, reset }) {
  useEffect(() => { Sentry.captureException(error); }, [error]);
  return (
    <main className="wrap" style={{ maxWidth: 560, padding: "48px 16px", display: "grid", gap: 12 }}>
      <h1 style={{ fontSize: 24, margin: 0 }}>Something went wrong on this page</h1>
      <p style={{ margin: 0 }}>Please reload. If it keeps happening, tap Help or WhatsApp us; we have been told about it.</p>
      <p className="muted" style={{ margin: 0 }}>ఈ పేజీలో సమస్య వచ్చింది. దయచేసి రీలోడ్ చేయండి.</p>
      <div className="row" style={{ gap: 10 }}>
        <button type="button" className="btn btn-red" onClick={() => window.location.reload()}>Reload</button>
        <button type="button" className="btn" onClick={() => reset()}>Try again</button>
        <a className="btn" href="/dashboard">My shops</a>
      </div>
    </main>
  );
}
