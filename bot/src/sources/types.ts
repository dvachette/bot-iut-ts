import type { CourseEvent } from "#/courseEvent";

// Where the courses of a group or a room come from.
export interface TimetableSource {
    // Identifies the calendar (same key = same events), used for caching and deduplication.
    readonly key: string;
    // Whether results may be memoized for a few minutes (false for sources edited by hand).
    readonly cacheable: boolean;
    // Courses starting within an inclusive range of calendar dates (YYYY-MM-DD, Paris time), sorted by start.
    fetchEvents(from: string, to: string): Promise<CourseEvent[]>;
}
