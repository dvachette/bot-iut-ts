import { test } from "node:test";
import assert from "node:assert/strict";
import { nextMondayInParis, parseIsoDate, rangeBounds, tomorrowInParis } from "./dateSet";

test("parses only real dates", () => {
    assert.equal(parseIsoDate("2026-12-03"), "2026-12-03");
    assert.equal(parseIsoDate("2026-02-30"), null);
    assert.equal(parseIsoDate("03/12/2026"), null);
});

test("week range goes from monday to sunday", () => {
    assert.deepEqual(rangeBounds("week", "2026-12-03"), { from: "2026-11-30", to: "2026-12-06" });
    assert.deepEqual(rangeBounds("day", "2026-12-03"), { from: "2026-12-03", to: "2026-12-03" });
});

test("tomorrow and next monday use the Paris calendar day", () => {
    // 23:30 UTC on Saturday Dec 5 is already Sunday Dec 6 in Paris.
    const lateSaturdayUtc = new Date("2026-12-05T23:30:00Z");
    assert.equal(tomorrowInParis(lateSaturdayUtc), "2026-12-07");
    assert.equal(nextMondayInParis(lateSaturdayUtc), "2026-12-07");
    assert.equal(nextMondayInParis(new Date("2026-12-03T10:00:00Z")), "2026-12-07");
});
