import { test } from "node:test";
import assert from "node:assert/strict";
import { isValidEdtUrl } from "#/edtConfig";
import { validateSandboxStore, type SandboxStore } from "#/sandbox";
import { configureSources, fetchCourseEvents, resolveSource } from "./index";
import { sandboxSource } from "./sandbox";

const ADE_URL = "https://edt.univ-lyon1.fr/jsp/custom/modules/plannings/anonymous_cal.jsp?resources=6163&projectId=1&calType=ical&firstDate=START&lastDate=END";

const STORE: SandboxStore = {
    g1: [
        { uid: "b", start: "2026-12-02T13:00:00Z", end: "2026-12-02T15:00:00Z", title: "Algo", location: "S26", teacher: "DUPONT" },
        { uid: "a", start: "2026-12-01T08:00:00Z", end: "2026-12-01T10:00:00Z", title: "Réseaux", location: "S13", teacher: "" },
        // 23:30 UTC on Dec 7 is Dec 8 in Paris
        { uid: "late", start: "2026-12-07T23:30:00Z", end: "2026-12-08T00:30:00Z", title: "Nuit", location: "", teacher: "" },
    ],
};

test("sandbox source returns the courses of the range, by Paris day, sorted", async () => {
    const events = await sandboxSource("g1", () => STORE).fetchEvents("2026-12-01", "2026-12-07");
    assert.deepEqual(events.map((e) => e.uid), ["a", "b"]);
    assert.ok(events[0].start instanceof Date);
});

test("sandbox source fails for an unknown calendar", async () => {
    await assert.rejects(sandboxSource("nope", () => STORE).fetchEvents("2026-12-01", "2026-12-07"));
});

test("sandbox URLs are rejected unless the sandbox is enabled", async () => {
    configureSources({ sandboxEnabled: false });
    assert.throws(() => resolveSource("sandbox://g1"));
    await assert.rejects(fetchCourseEvents("sandbox://g1", "2026-12-01", "2026-12-07"));

    configureSources({ sandboxEnabled: true });
    assert.equal(resolveSource("sandbox://g1").cacheable, false);
    assert.equal(resolveSource(ADE_URL).cacheable, true);
    configureSources({ sandboxEnabled: false });
});

test("URL validation accepts sandbox URLs only on demand", () => {
    assert.equal(isValidEdtUrl(ADE_URL), true);
    assert.equal(isValidEdtUrl("sandbox://g1"), false);
    assert.equal(isValidEdtUrl("sandbox://g1", { allowSandbox: true }), true);
    assert.equal(isValidEdtUrl("sandbox://../etc", { allowSandbox: true }), false);
    assert.equal(isValidEdtUrl("https://evil.example/x", { allowSandbox: true }), false);
});

test("sandbox store validation", () => {
    assert.equal(validateSandboxStore(STORE), null);
    assert.notEqual(validateSandboxStore({ "bad name": [] }), null);
    const reversed = { g1: [{ ...STORE.g1[0], end: "2026-12-02T12:00:00Z" }] };
    assert.notEqual(validateSandboxStore(reversed), null);
    const duplicated = { g1: [STORE.g1[0], STORE.g1[0]] };
    assert.notEqual(validateSandboxStore(duplicated), null);
});
