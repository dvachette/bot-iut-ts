import * as ical from "node-ical";
import type { CourseEvent } from "#/courseEvent";
import type { TimetableSource } from "./types";

const FETCH_TIMEOUT_MS = 15_000;

export function buildEdtUrl(template: string, startIsoDate: string, endIsoDate: string): string {
    return template.replace("START", startIsoDate).replace("END", endIsoDate);
}

// ADE puts "group / teacher / export date" in the description: the teacher is the second line from the end.
function extractTeacher(description: string | undefined): string {
    const lines = (description ?? "")
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .reverse();
    return lines.length >= 2 ? lines[1] : "";
}

export function parseCourseEvents(icsText: string): CourseEvent[] {
    const data = ical.parseICS(icsText);
    return Object.values(data)
        .filter((entry): entry is ical.VEvent => entry.type === "VEVENT")
        .map((event) => ({
            uid: event.uid ?? `${event.summary}-${event.start.toISOString()}`,
            start: new Date(event.start),
            end: new Date(event.end),
            title: event.summary || "Sans titre",
            location: event.location || "",
            teacher: extractTeacher(event.description),
        }))
        .sort((a, b) => a.start.getTime() - b.start.getTime());
}

export async function fetchIcs(url: string): Promise<string> {
    const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!response.ok) {
        throw new Error(`HTTP ${response.status} while downloading ${url}`);
    }
    const body = await response.text();
    if (!body.includes("BEGIN:VCALENDAR")) {
        throw new Error(`Response from ${url} is not an iCalendar file`);
    }
    return body;
}

// Université Lyon 1 ADE: iCalendar export URL with START/END date placeholders.
export function adeSource(template: string): TimetableSource {
    return {
        key: template,
        cacheable: true,
        fetchEvents: async (from, to) => parseCourseEvents(await fetchIcs(buildEdtUrl(template, from, to))),
    };
}
