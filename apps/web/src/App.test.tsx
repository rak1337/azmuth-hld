import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "./App";
import { STORAGE_KEY } from "./graph/persistence";

/** A structurally valid document, used to drive the load and save paths. */
const VALID_DOCUMENT = {
  schema_version: "0.1.0",
  graph_id: "graph-test",
  revision: "rev-0001",
  nodes: [{ id: "svc-a", kind: "service", label: "Alpha", configuration: {} }],
  edges: [],
  provenance: {},
};

/**
 * Stubs both endpoints the shell talks to.
 *
 * The validator's answer is routed by URL so a test can exercise the accepted, rejected and
 * unreachable cases without touching the health indicator.
 */
function stubApi(validator: () => unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/graphs/validate")) {
        return Promise.resolve(validator());
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ status: "ok", service: "azmuth-hld-api", version: "0.0.0" }),
      });
    }),
  );
}

function validReport() {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      report_version: "0.1.0",
      contract_version_seen: "0.1.0",
      outcome: "valid",
      errors: [],
    }),
  };
}

function stubFetchReachable() {
  stubApi(validReport);
}

/** Submits the form that owns the named button without relying on jsdom form navigation. */
function submitForm(buttonName: string): void {
  const form = screen.getByRole("button", { name: buttonName }).closest("form");
  if (form === null) {
    throw new Error(`no form found for button ${buttonName}`);
  }
  fireEvent.submit(form);
}

function workbenchStatus(): HTMLElement {
  return screen.getByRole("status", { name: "Workbench status" });
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe("App shell", () => {
  it("renders the workbench landmarks and says explicitly that empty regions are empty", () => {
    stubFetchReachable();
    render(<App />);

    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Azmuth HLD" })).toBeInTheDocument();

    for (const region of ["System tree", "Canvas", "Inspector", "Causal timeline", "Status"]) {
      expect(screen.getByRole("heading", { name: region })).toBeInTheDocument();
    }

    expect(screen.getByText(/Empty\. No nodes in the graph yet/)).toBeInTheDocument();
    expect(screen.getByText(/Empty\. No nodes to draw/)).toBeInTheDocument();
    expect(screen.getByText(/Empty\. Select a node/)).toBeInTheDocument();
    expect(screen.getByText(/Empty\. No simulation has run/)).toBeInTheDocument();

    // Nothing is fabricated: no metric, recommendation or evidence text exists yet.
    expect(screen.queryByText(/recommendation/i)).toBeNull();
    expect(screen.queryByText(/latency/i)).toBeNull();
  });

  it("exposes the toolbar, undo and redo state and the local-validation statement as text", () => {
    stubFetchReachable();
    render(<App />);

    expect(screen.getByRole("button", { name: "Add node" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Redo" })).toBeDisabled();
    expect(screen.getByText(/Rust remains the authoritative validator/)).toBeInTheDocument();
    expect(screen.getByText(/there is no HTTP route that imports a graph/)).toBeInTheDocument();
  });

  it("reports an unavailable API in text rather than color alone", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("connection refused")));
    render(<App />);

    expect(await screen.findByText(/API unavailable: connection refused/)).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "API health" })).toHaveTextContent(
      /API unavailable: connection refused/,
    );
  });

  it("confirms the reached service in text", async () => {
    stubFetchReachable();
    render(<App />);

    expect(await screen.findByText(/API reached: azmuth-hld-api v0\.0\.0/)).toBeInTheDocument();
  });
});

describe("App editing", () => {
  it("adds a node and shows it in the tree, the canvas and the inspector", () => {
    stubFetchReachable();
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Add node" }));

    expect(screen.getByRole("treeitem", { name: /Service 1/ })).toBeInTheDocument();
    expect(screen.getByTestId("graph-canvas")).toBeInTheDocument();
    expect(screen.getByText(/Node id:/)).toHaveTextContent("node-1");
    expect(screen.getByText(/Kind: Service/)).toBeInTheDocument();
    expect(screen.getByText(/^Configuration: no values set$/)).toBeInTheDocument();
    expect(workbenchStatus()).toHaveTextContent(/Added a Service node/);
  });

  it("supports the keyboard flow through the tree and the inspector", () => {
    stubFetchReachable();
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Add node" }));

    // Arrow keys move focus; Enter selects.
    const tree = screen.getByRole("tree");
    fireEvent.keyDown(tree, { key: "ArrowDown" });
    const item = screen.getByRole("treeitem", { name: /Service 1/ });
    expect(item).toHaveFocus();

    fireEvent.keyDown(item, { key: "Enter" });
    expect(item).toHaveAttribute("aria-selected", "true");

    // Rename from the inspector.
    fireEvent.change(screen.getByLabelText("Label"), { target: { value: "Edge API" } });
    submitForm("Rename node");
    expect(screen.getByRole("treeitem", { name: /Edge API/ })).toBeInTheDocument();
    expect(workbenchStatus()).toHaveTextContent(/Renamed node-1 to/);

    // Edit permitted configuration.
    fireEvent.change(screen.getByLabelText("replicas"), { target: { value: "4" } });
    submitForm("Apply configuration");
    expect(screen.getByText(/^Configuration: replicas=4$/)).toBeInTheDocument();

    // Delete and assert focus lands on the accessible tree.
    fireEvent.click(screen.getByRole("button", { name: "Delete node" }));
    expect(screen.getByRole("tree")).toHaveFocus();
    expect(screen.queryByRole("treeitem")).toBeNull();
    expect(screen.getByText(/Empty\. Select a node/)).toBeInTheDocument();
    expect(workbenchStatus()).toHaveTextContent(/Deleted node-1/);

    // Undo restores the node (and its edge-free document); redo deletes it again.
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByRole("treeitem", { name: /Edge API/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Redo" }));
    expect(screen.queryByRole("treeitem")).toBeNull();
  });

  it("conveys selection in text and ARIA, not by colour alone", () => {
    stubFetchReachable();
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Add node" }));
    const item = screen.getByRole("treeitem", { name: /Service 1/ });

    expect(item).toHaveAttribute("aria-selected", "true");
    expect(item).toHaveTextContent(/selected/);
    expect(workbenchStatus()).not.toBeEmptyDOMElement();
  });

  it("resets configuration when the kind changes", () => {
    stubFetchReachable();
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Add node" }));
    fireEvent.change(screen.getByLabelText("replicas"), { target: { value: "3" } });
    submitForm("Apply configuration");
    expect(screen.getByText(/^Configuration: replicas=3$/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Kind"), { target: { value: "cache" } });
    submitForm("Change kind");

    expect(screen.getByText(/^Kind: Cache$/)).toBeInTheDocument();
    expect(screen.getByText(/^Configuration: no values set$/)).toBeInTheDocument();
    expect(screen.getByLabelText("eviction")).toBeInTheDocument();
  });

  it("does not partially load a corrupted stored graph", () => {
    stubFetchReachable();
    window.localStorage.setItem(STORAGE_KEY, "{ not json");
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Load" }));

    expect(workbenchStatus()).toHaveTextContent(/Load failed\. The editor is unchanged\./);
    expect(screen.getByText(/Empty\. No nodes in the graph yet/)).toBeInTheDocument();
  });

  it("saves and then loads the document again", async () => {
    stubFetchReachable();
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Add node" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(workbenchStatus()).toHaveTextContent(/Saved 1 nodes and 0 edges/);
    });
    expect(workbenchStatus()).toHaveTextContent(/authoritative validator accepted/);

    fireEvent.click(screen.getByRole("button", { name: "Delete node" }));
    expect(screen.queryByRole("treeitem")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Load" }));
    await waitFor(() => {
      expect(workbenchStatus()).toHaveTextContent(/Loaded 1 nodes and 0 edges/);
    });
    expect(screen.getByRole("treeitem", { name: /Service 1/ })).toBeInTheDocument();
  });

  it("refuses a document the authoritative validator rejects", async () => {
    stubApi(() => ({
      ok: true,
      status: 200,
      json: async () => ({
        report_version: "0.1.0",
        contract_version_seen: "0.1.0",
        outcome: "invalid",
        errors: [{ code: "DUPLICATE_ID", path: "/nodes/1/id", message: "duplicate" }],
      }),
    }));
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(VALID_DOCUMENT));
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Load" }));

    await waitFor(() => {
      expect(workbenchStatus()).toHaveTextContent(/Load refused/);
    });
    expect(workbenchStatus()).toHaveTextContent(/DUPLICATE_ID \(\/nodes\/1\/id\)/);
    // Nothing was applied: the editor is still empty.
    expect(screen.getByText(/Empty\. No nodes in the graph yet/)).toBeInTheDocument();
  });

  it("never treats an unreachable validator as acceptance", async () => {
    stubApi(() => Promise.reject(new Error("connection refused")));
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(VALID_DOCUMENT));
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Load" }));

    await waitFor(() => {
      expect(workbenchStatus()).toHaveTextContent(/NOT verified/);
    });
    // Still empty: an unknown verdict must not replace the document.
    expect(screen.getByText(/Empty\. No nodes in the graph yet/)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Load without semantic verification" }),
    );
    expect(workbenchStatus()).toHaveTextContent(/WITHOUT semantic verification/);
    expect(screen.getByRole("treeitem", { name: /Alpha/ })).toBeInTheDocument();
  });
});
