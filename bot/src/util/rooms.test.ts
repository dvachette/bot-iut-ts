import { test } from "node:test";
import assert from "node:assert/strict";
import type { CourseEvent } from "#/courseEvent";
import { computeAvailability } from "./rooms";

function course(uid: string, start: string, end: string): CourseEvent {
    return { uid, start: new Date(start), end: new Date(end), title: uid, location: "S26", teacher: "" };
}

const events = [
    course("b", "2026-12-01T13:00:00Z", "2026-12-01T15:00:00Z"),
    course("a", "2026-12-01T08:00:00Z", "2026-12-01T10:00:00Z"),
];

test("busy during a course", () => {
    const result = computeAvailability(events, new Date("2026-12-01T09:00:00Z"));
    assert.equal(result.free, false);
    assert.equal(!result.free && result.currentEvent.uid, "a");
});

test("free until the next course", () => {
    const result = computeAvailability(events, new Date("2026-12-01T10:00:00Z"));
    assert.deepEqual(result, { free: true, until: new Date("2026-12-01T13:00:00Z") });
});

test("free for the rest of the day after the last course", () => {
    assert.deepEqual(computeAvailability(events, new Date("2026-12-01T16:00:00Z")), { free: true, until: null });
});
