import { test } from "node:test";
import assert from "node:assert/strict";
import type { CourseEvent } from "#/courseEvent";
import { deserializeSnapshot, diffSnapshots, serializeSnapshot, type TimetableSnapshot } from "./eventDiff";

function course(uid: string, start: string, overrides: Partial<CourseEvent> = {}): CourseEvent {
    const startDate = new Date(start);
    return {
        uid,
        start: startDate,
        end: new Date(startDate.getTime() + 2 * 3600 * 1000),
        title: `Cours ${uid}`,
        location: "S26",
        teacher: "DUPONT JEAN",
        ...overrides,
    };
}

function snapshot(from: string, to: string, events: CourseEvent[]): TimetableSnapshot {
    return { from, to, events };
}

const NOW = new Date("2026-12-01T06:00:00Z");

test("no change gives an empty diff", () => {
    const events = [course("a", "2026-12-01T08:00:00Z"), course("b", "2026-12-02T08:00:00Z")];
    assert.deepEqual(diffSnapshots(snapshot("2026-12-01", "2026-12-07", events), snapshot("2026-12-01", "2026-12-07", [...events]), NOW), []);
});

test("detects added, removed and modified events, sorted by start", () => {
    const before = snapshot("2026-12-01", "2026-12-07", [
        course("a", "2026-12-03T08:00:00Z"),
        course("b", "2026-12-02T08:00:00Z"),
    ]);
    const after = snapshot("2026-12-01", "2026-12-07", [
        course("a", "2026-12-03T08:00:00Z", { location: "S13" }),
        course("c", "2026-12-01T13:00:00Z"),
    ]);
    const changes = diffSnapshots(before, after, NOW);
    assert.deepEqual(changes.map((c) => c.kind), ["added", "removed", "modified"]);
});

test("a moved event (same uid, new time) is a modification", () => {
    const before = snapshot("2026-12-01", "2026-12-07", [course("a", "2026-12-03T08:00:00Z")]);
    const after = snapshot("2026-12-01", "2026-12-07", [course("a", "2026-12-04T13:00:00Z")]);
    const changes = diffSnapshots(before, after, NOW);
    assert.equal(changes.length, 1);
    assert.equal(changes[0].kind, "modified");
});

test("window moving forward does not report events entering or leaving it", () => {
    const before = snapshot("2026-11-30", "2026-12-06", [
        course("old", "2026-11-30T08:00:00Z"),
        course("kept", "2026-12-02T08:00:00Z"),
    ]);
    const after = snapshot("2026-12-01", "2026-12-07", [
        course("kept", "2026-12-02T08:00:00Z"),
        course("new", "2026-12-07T08:00:00Z"),
    ]);
    assert.deepEqual(diffSnapshots(before, after, NOW), []);
});

test("finished events are ignored", () => {
    const now = new Date("2026-12-01T12:00:00Z");
    const before = snapshot("2026-12-01", "2026-12-07", [course("morning", "2026-12-01T08:00:00Z")]);
    const after = snapshot("2026-12-01", "2026-12-07", []);
    assert.deepEqual(diffSnapshots(before, after, now), []);
});

test("Paris calendar day is used for the window, not the UTC day", () => {
    // 23:30 UTC on Dec 7 is already Dec 8 in Paris: outside the window.
    const before = snapshot("2026-12-01", "2026-12-07", []);
    const after = snapshot("2026-12-01", "2026-12-07", [course("late", "2026-12-07T23:30:00Z")]);
    assert.deepEqual(diffSnapshots(before, after, NOW), []);
});

test("snapshot serialization round-trips dates", () => {
    const original = { url: "https://example.test", ...snapshot("2026-12-01", "2026-12-07", [course("a", "2026-12-03T08:00:00Z")]) };
    const restored = deserializeSnapshot(serializeSnapshot(original));
    assert.deepEqual(restored, original);
});
