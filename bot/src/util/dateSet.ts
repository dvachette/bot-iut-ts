import { addDays, mondayOf, toParisIsoDate } from "./timetable";

export type TimetableRange = "day" | "week";

// All dates are calendar dates (YYYY-MM-DD) in Paris time.
export function rangeBounds(range: TimetableRange, isoDate: string): { from: string; to: string } {
    if (range === "day") {
        return { from: isoDate, to: isoDate };
    }
    const from = mondayOf(isoDate);
    return { from, to: addDays(from, 6) };
}

// Validates a YYYY-MM-DD string and returns it, or null when it is not a real date.
export function parseIsoDate(value: string): string | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    if (!match) {
        return null;
    }
    const [, y, m, d] = match;
    const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
    const isValid =
        date.getUTCFullYear() === Number(y) &&
        date.getUTCMonth() === Number(m) - 1 &&
        date.getUTCDate() === Number(d);
    return isValid ? `${y}-${m}-${d}` : null;
}

export function tomorrowInParis(now: Date = new Date()): string {
    return addDays(toParisIsoDate(now), 1);
}

// Monday of next week (on a Sunday: the next day).
export function nextMondayInParis(now: Date = new Date()): string {
    return addDays(mondayOf(toParisIsoDate(now)), 7);
}
