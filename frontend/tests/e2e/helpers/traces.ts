/** An OpenTelemetry JSON export for the import journeys, built here so every suite replays the same trace. */

const EPOCH = 1700000000000000000n;
const attr = (key: string, value: string) => ({ key, value: { stringValue: value } });
const span = (spanId: string, parentSpanId: string, kind: number, atMs: number, ms: number, attributes: ReturnType<typeof attr>[] = []) => ({
  traceId: "t1",
  spanId,
  parentSpanId,
  kind,
  startTimeUnixNano: String(EPOCH + BigInt(atMs * 1e6)),
  endTimeUnixNano: String(EPOCH + BigInt((atMs + ms) * 1e6)),
  attributes,
});

/** 20 checkouts through a gateway to the orders database, a burst in the first half second then a pause. */
export function traceFile(): string {
  const gateway = [];
  const api = [];
  for (let index = 0; index < 20; index++) {
    const at = index < 15 ? index * 30 : 1500 + index * 10;
    gateway.push(span(`g${index}`, "", 2, at, 30), span(`gc${index}`, `g${index}`, 3, at, 25));
    api.push(span(`a${index}`, `gc${index}`, 2, at, 20), span(`ad${index}`, `a${index}`, 3, at, 8, [attr("db.system", "postgresql"), attr("db.name", "orders")]));
  }
  return JSON.stringify({
    resourceSpans: [
      { resource: { attributes: [attr("service.name", "gateway")] }, scopeSpans: [{ spans: gateway }] },
      { resource: { attributes: [attr("service.name", "checkout-api")] }, scopeSpans: [{ spans: api }] },
    ],
  });
}
