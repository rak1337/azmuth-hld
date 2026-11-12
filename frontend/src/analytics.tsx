import { useEffect, useState } from "react";

/** The one public site. Analytics runs only there, and only over HTTPS. */
const SITE_HOST = "azmuth.rakshak.dev";
const SITE_URL = `https://${SITE_HOST}/`;
const measurementId = import.meta.env.VITE_GOOGLE_ANALYTICS_ID as string | undefined;
const enabled = import.meta.env.PROD && window.location.protocol === "https:" && window.location.hostname === SITE_HOST &&
  /^G-[A-Z0-9]+$/.test(measurementId ?? "");
const consentKey = "azmuth.analytics-consent";
let started = false;

function startAnalytics() {
  if (!enabled || started || !measurementId) return;
  started = true;
  const analyticsWindow = window as Window & { dataLayer?: unknown[] };
  analyticsWindow.dataLayer ??= [];
  function gtag(...args: unknown[]) {
    // Google's tag queue expects the standard arguments object.
    // eslint-disable-next-line prefer-rest-params
    analyticsWindow.dataLayer?.push(arguments);
    void args;
  }
  gtag("consent", "default", { analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" });
  gtag("js", new Date());
  gtag("config", measurementId, {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    ignore_referrer: true,
    page_location: SITE_URL,
    page_title: "Azmuth HLD",
  });
  gtag("event", "page_view", { page_location: SITE_URL, page_title: "Azmuth HLD", page_referrer: "" });
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
  document.head.append(script);
}

function savedConsent(): string | null {
  try { return localStorage.getItem(consentKey); } catch { return null; }
}

export function AnalyticsConsent() {
  const [consent, setConsent] = useState(savedConsent);
  useEffect(() => { if (consent === "allow") startAnalytics(); }, [consent]);
  if (!enabled) return null;
  function choose(value: string) {
    try { localStorage.setItem(consentKey, value); } catch { /* Session-only consent still works. */ }
    setConsent(value);
    if (value === "allow") startAnalytics();
    else if (started) {
      for (const cookie of document.cookie.split(";")) {
        const name = cookie.trim().split("=")[0] ?? "";
        if (name === "_ga" || name.startsWith("_ga_")) {
          for (const domain of ["", `; domain=${SITE_HOST}`, "; domain=.rakshak.dev"]) {
            document.cookie = `${name}=; Max-Age=0; path=/${domain}`;
          }
        }
      }
      window.location.reload();
    }
  }
  return <aside className="analytics-choice" aria-label="Analytics preferences">
    {consent === null ? <>
      <span>Allow Google Analytics to measure visits? Your diagrams stay on this device.</span>
      <button onClick={() => choose("deny")}>No thanks</button>
      <button onClick={() => choose("allow")}>Allow</button>
    </> : <button onClick={() => setConsent(null)}>Analytics preferences</button>}
  </aside>;
}
