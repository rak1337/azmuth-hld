/** Run the canonical Rust engine in a disposable worker. Abort terminates CPU work. */
export async function engineFetch(url: string, options: RequestInit = {}): Promise<Response> {
  // HTTP is retained for native-engine parity tests and optional local API development.
  if (import.meta.env.MODE === "test" || import.meta.env.VITE_ENGINE_TRANSPORT === "http") {
    return fetch(url, options);
  }
  const operation = url.split("/").pop() ?? "";
  const signal = options.signal;
  if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  return new Promise<Response>((resolve, reject) => {
    const finish = () => { window.clearTimeout(timeout); signal?.removeEventListener("abort", abort); worker.terminate(); };
    const abort = () => { finish(); reject(new DOMException("Cancelled", "AbortError")); };
    const timeout = window.setTimeout(() => { finish(); reject(new Error("Browser engine exceeded the 60-second computation budget")); }, 60_000);
    signal?.addEventListener("abort", abort, { once: true });
    worker.onerror = () => { finish(); reject(new Error("Browser engine could not start")); };
    worker.onmessage = ({ data }: MessageEvent<{ body?: string; error?: string }>) => {
      finish();
      if (data.error !== undefined || data.body === undefined) reject(new Error(data.error ?? "Engine returned no response"));
      else resolve(new Response(data.body, { status: 200, headers: { "content-type": "application/json" } }));
    };
    worker.postMessage({ operation, body: typeof options.body === "string" ? options.body : "" });
  });
}
