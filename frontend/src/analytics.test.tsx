import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

const realWindow = window;
afterEach(() => {
  cleanup();
  document.querySelectorAll('script[src*="googletagmanager.com"]').forEach((script) => script.remove());
  localStorage.clear();
  delete (realWindow as Window & { dataLayer?: unknown[] }).dataLayer;
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function load(hostname: string, protocol = "https:") {
  vi.stubEnv("PROD", true);
  vi.stubEnv("VITE_GOOGLE_ANALYTICS_ID", "G-TEST123");
  vi.stubGlobal("window", new Proxy(realWindow, {
    get(target, key) {
      if (key === "location") return { hostname, protocol, reload: vi.fn() };
      return Reflect.get(target, key, target);
    },
  }));
  return (await import("./analytics")).AnalyticsConsent;
}

test("local and preview hosts never load tracking", async () => {
  const Consent = await load("localhost");
  render(<Consent />);
  expect(screen.queryByLabelText("Analytics preferences")).toBeNull();
  expect(document.querySelector('script[src*="googletagmanager.com"]')).toBeNull();
});

test("the public site over plain HTTP never loads tracking", async () => {
  const Consent = await load("azmuth.rakshak.dev", "http:");
  render(<Consent />);
  expect(screen.queryByLabelText("Analytics preferences")).toBeNull();
  expect(document.querySelector('script[src*="googletagmanager.com"]')).toBeNull();
});

test("production tracking waits for explicit consent and excludes graph content", async () => {
  const Consent = await load("azmuth.rakshak.dev");
  render(<Consent />);
  expect(document.querySelector('script[src*="googletagmanager.com"]')).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Allow" }));
  expect(document.querySelectorAll('script[src*="googletagmanager.com"]')).toHaveLength(1);
  const queue = (realWindow as unknown as Window & { dataLayer: Array<ArrayLike<unknown>> }).dataLayer.map((entry) => Array.from(entry));
  expect(queue.find((entry) => entry[0] === "config")?.[2]).toMatchObject({
    allow_google_signals: false, page_location: "https://azmuth.rakshak.dev/", page_title: "Azmuth HLD",
  });
  expect(queue.find((entry) => entry[0] === "consent")?.[2]).toMatchObject({ ad_storage: "denied", ad_user_data: "denied" });
});

test("declining consent keeps Google scripts unloaded", async () => {
  const Consent = await load("azmuth.rakshak.dev");
  render(<Consent />);
  fireEvent.click(screen.getByRole("button", { name: "No thanks" }));
  expect(localStorage.getItem("azmuth.analytics-consent")).toBe("deny");
  expect(document.querySelector('script[src*="googletagmanager.com"]')).toBeNull();
});
