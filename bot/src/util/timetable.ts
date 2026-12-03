import * as ical from "node-ical";
import type { CourseEvent } from "#/courseEvent";

const FETCH_TIMEOUT_MS = 15_000;
const TIME_ZONE = "Europe/Paris";

const isoDateFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
});

// Calendar date (YYYY-MM-DD) of an instant, as seen in Paris.
export function toParisIsoDate(date: Date): string {
    return isoDateFormatter.format(date);
}

export function addDays(isoDate: string, days: number): string {
    const date = new Date(`${isoDate}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
}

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

// Inclusive range of calendar dates (YYYY-MM-DD).
export async function fetchCourseEvents(template: string, startIsoDate: string, endIsoDate: string): Promise<CourseEvent[]> {
    return parseCourseEvents(await fetchIcs(buildEdtUrl(template, startIsoDate, endIsoDate)));
}

const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { readonly expiresAt: number; readonly events: Promise<CourseEvent[]> }>();

// Same as fetchCourseEvents, memoized for a few minutes (concurrent callers share one request).
export function fetchCourseEventsCached(template: string, startIsoDate: string, endIsoDate: string): Promise<CourseEvent[]> {
    const url = buildEdtUrl(template, startIsoDate, endIsoDate);
    const now = Date.now();
    for (const [key, entry] of cache) {
        if (entry.expiresAt <= now) {
            cache.delete(key);
        }
    }
    const hit = cache.get(url);
    if (hit !== undefined) {
        return hit.events;
    }
    const events = fetchIcs(url).then(parseCourseEvents);
    cache.set(url, { expiresAt: now + CACHE_TTL_MS, events });
    events.catch(() => cache.delete(url));
    return events;
}
