import init, { execute } from "./generated/azmuth_engine";

interface Job { readonly operation: string; readonly body: string }
const worker = self as unknown as {
  onmessage: ((event: MessageEvent<Job>) => void) | null;
  postMessage: (answer: { body?: string; error?: string }) => void;
};
worker.onmessage = async ({ data }) => {
  try {
    await init();
    worker.postMessage({ body: execute(data.operation, data.body) });
  } catch (error) {
    worker.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
