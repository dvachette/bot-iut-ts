import type { CourseEvent } from "#/courseEvent";
import { toParisIsoDate } from "./timetable";

// Events of one group over an inclusive range of calendar dates (YYYY-MM-DD, Paris time).
export interface TimetableSnapshot {
    readonly from: string;
    readonly to: string;
    readonly events: readonly CourseEvent[];
}

export type EventChange =
    | { readonly kind: "added"; readonly event: CourseEvent }
    | { readonly kind: "removed"; readonly event: CourseEvent }
    | { readonly kind: "modified"; readonly before: CourseEvent; readonly after: CourseEvent };

const COMPARED_FIELDS = ["title", "location", "teacher"] as const;

export function isSameEvent(a: CourseEvent, b: CourseEvent): boolean {
    return (
        a.start.getTime() === b.start.getTime() &&
        a.end.getTime() === b.end.getTime() &&
        COMPARED_FIELDS.every((field) => a[field] === b[field])
    );
}

function changeStart(change: EventChange): number {
    return (change.kind === "modified" ? change.after : change.event).start.getTime();
}

// Only events both snapshots cover (date range overlap) and not finished yet are compared,
// so that the window moving forward each day does not report spurious additions or removals.
export function diffSnapshots(before: TimetableSnapshot, after: TimetableSnapshot, now: Date): EventChange[] {
    const from = before.from > after.from ? before.from : after.from;
    const to = before.to < after.to ? before.to : after.to;
    if (from > to) {
        return [];
    }

    const relevant = (event: CourseEvent): boolean => {
        const day = toParisIsoDate(event.start);
        return day >= from && day <= to && event.end.getTime() > now.getTime();
    };
    const index = (events: readonly CourseEvent[]): Map<string, CourseEvent> =>
        new Map(events.filter(relevant).map((event) => [event.uid, event]));

    const beforeByUid = index(before.events);
    const afterByUid = index(after.events);
    const changes: EventChange[] = [];

    for (const [uid, event] of afterByUid) {
        const previous = beforeByUid.get(uid);
        if (previous === undefined) {
            changes.push({ kind: "added", event });
        } else if (!isSameEvent(previous, event)) {
            changes.push({ kind: "modified", before: previous, after: event });
        }
    }
    for (const [uid, event] of beforeByUid) {
        if (!afterByUid.has(uid)) {
            changes.push({ kind: "removed", event });
        }
    }

    return changes.sort((a, b) => changeStart(a) - changeStart(b));
}

export function countEventsInRange(snapshot: TimetableSnapshot, from: string, to: string): number {
    return snapshot.events.filter((event) => {
        const day = toParisIsoDate(event.start);
        return day >= from && day <= to;
    }).length;
}

interface SerializedEvent extends Omit<CourseEvent, "start" | "end"> {
    readonly start: string;
    readonly end: string;
}

export type StoredSnapshot = TimetableSnapshot & {
    readonly url: string;
    // When the calendar was last downloaded successfully (absent in snapshots written by older versions).
    readonly checkedAt?: string;
};

export function serializeSnapshot(snapshot: StoredSnapshot): string {
    return JSON.stringify(snapshot, null, 2);
}

export function deserializeSnapshot(raw: string): StoredSnapshot {
    const parsed = JSON.parse(raw) as { url: string; checkedAt?: string; from: string; to: string; events: SerializedEvent[] };
    return {
        url: parsed.url,
        ...(parsed.checkedAt === undefined ? {} : { checkedAt: parsed.checkedAt }),
        from: parsed.from,
        to: parsed.to,
        events: parsed.events.map((event) => ({ ...event, start: new Date(event.start), end: new Date(event.end) })),
    };
}
