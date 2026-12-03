import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, mondayOf, parisDateTimeToInstant, toParisIsoDate } from "./timetable";
import { buildEdtUrl, parseCourseEvents } from "../sources/ade";
import { EMBED_LIMITS, packFieldsIntoEmbeds, splitLinesIntoFields } from "./embeds";

const ICS = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "BEGIN:VEVENT",
    "UID:ADE-2",
    "DTSTART:20261201T130000Z",
    "DTEND:20261201T150000Z",
    "SUMMARY:Algo avancée",
    "LOCATION:S13",
    "DESCRIPTION:\\n\\nG1S5A\\nDUPONT JEAN\\n(Exporté le:01/12/2026 10:00)\\n",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:ADE-1",
    "DTSTART:20261201T080000Z",
    "DTEND:20261201T100000Z",
    "SUMMARY:Réseaux",
    "END:VEVENT",
    "END:VCALENDAR",
].join("\r\n");

test("parses ADE events sorted by start, with the teacher from the description", () => {
    const events = parseCourseEvents(ICS);
    assert.deepEqual(events.map((e) => e.uid), ["ADE-1", "ADE-2"]);
    assert.equal(events[1].teacher, "DUPONT JEAN");
    assert.equal(events[1].location, "S13");
    assert.equal(events[0].location, "");
    assert.equal(events[0].teacher, "");
});

test("builds the URL from its START/END template", () => {
    assert.equal(buildEdtUrl("https://x/?firstDate=START&lastDate=END", "2026-12-01", "2026-12-07"), "https://x/?firstDate=2026-12-01&lastDate=2026-12-07");
});

test("date helpers use Paris time and cross month boundaries", () => {
    assert.equal(toParisIsoDate(new Date("2026-12-07T23:30:00Z")), "2026-12-08");
    assert.equal(addDays("2026-12-30", 3), "2027-01-02");
});

test("embed fields and embeds stay within Discord limits", () => {
    const line = (i: number): string => `**Cours ${i}** : ${"x".repeat(120)}\n<t:1:t> - <t:2:t> en __S${i}__`;
    const fields = [0, 1, 2, 3, 4, 5].flatMap((d) => splitLinesIntoFields(`jour ${d}`, Array.from({ length: 12 }, (_, i) => line(i))));
    fields.push(...splitLinesIntoFields("énorme", ["y".repeat(5000)]));

    for (const field of fields) {
        assert.ok(field.value.length <= EMBED_LIMITS.fieldValue);
    }
    for (const embed of packFieldsIntoEmbeds(fields)) {
        const size = embed.reduce((total, f) => total + f.name.length + f.value.length, 0);
        assert.ok(embed.length <= EMBED_LIMITS.fieldsPerEmbed);
        assert.ok(size + EMBED_LIMITS.title <= EMBED_LIMITS.totalChars);
    }
});

test("converts Paris wall-clock time to an instant, winter and summer", () => {
    assert.equal(parisDateTimeToInstant("2026-12-01", "14:30").toISOString(), "2026-12-01T13:30:00.000Z");
    assert.equal(parisDateTimeToInstant("2026-06-01", "14:30").toISOString(), "2026-06-01T12:30:00.000Z");
});

test("finds the monday of a week", () => {
    assert.equal(mondayOf("2026-12-03"), "2026-11-30");
    assert.equal(mondayOf("2026-12-06"), "2026-11-30");
    assert.equal(mondayOf("2026-11-30"), "2026-11-30");
});
