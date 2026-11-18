import { describe, expect, it } from "vitest";

import { hrefFor, learnHref, parseRoute, rememberLearnPlace } from "./route";

describe("parseRoute", () => {
  it("sends a bare address and shared document links to the Lab", () => {
    expect(parseRoute("")).toEqual({ kind: "lab" });
    expect(parseRoute("#/")).toEqual({ kind: "lab" });
    expect(parseRoute("#/lab")).toEqual({ kind: "lab" });
    expect(parseRoute("#d=1.abc")).toEqual({ kind: "lab" });
    expect(parseRoute("#/learning")).toEqual({ kind: "lab" });
  });

  it("reads the course map and a lesson step, counting steps from one", () => {
    expect(parseRoute("#/learn")).toEqual({ kind: "learn" });
    expect(parseRoute("#/learn/")).toEqual({ kind: "learn" });
    expect(parseRoute("#/learn/one-request")).toEqual({ kind: "lesson", lessonId: "one-request", step: 0 });
    expect(parseRoute("#/learn/one-request/3")).toEqual({ kind: "lesson", lessonId: "one-request", step: 2 });
    expect(parseRoute("#/learn/one-request/zero")).toEqual({ kind: "lesson", lessonId: "one-request", step: 0 });
    expect(parseRoute("#/learn/one-request/-4")).toEqual({ kind: "lesson", lessonId: "one-request", step: 0 });
  });

  it("reads the cheatsheets, with or without a chapter", () => {
    expect(parseRoute("#/learn/sheets")).toEqual({ kind: "sheets", lessonId: null });
    expect(parseRoute("#/learn/sheets/queues")).toEqual({ kind: "sheets", lessonId: "queues" });
  });

  it("round-trips through hrefFor", () => {
    for (const hash of ["#/learn", "#/lab", "#/learn/queues/2", "#/learn/sheets", "#/learn/sheets/caching"]) expect(hrefFor(parseRoute(hash))).toBe(hash);
  });
});

describe("the Learn tab's address", () => {
  it("comes back to the chapter step last open, and ignores a Lab address", () => {
    rememberLearnPlace("#/learn/queues/3");
    expect(learnHref()).toBe("#/learn/queues/3");
    rememberLearnPlace("#/lab");
    expect(learnHref()).toBe("#/learn/queues/3");
    rememberLearnPlace("#/learn");
    expect(learnHref()).toBe("#/learn");
  });
});
