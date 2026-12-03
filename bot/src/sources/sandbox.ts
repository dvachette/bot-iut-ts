import type { CourseEvent } from "#/courseEvent";
import { readSandboxStore } from "#/sandboxStore";
import { toParisIsoDate } from "../util/timetable";
import type { TimetableSource } from "./types";

// Hand-made calendar stored in var/sandbox.json and edited from the web manager (test instances only).
export function sandboxSource(name: string, readStore = readSandboxStore): TimetableSource {
    return {
        key: `sandbox://${name}`,
        cacheable: false,
        fetchEvents: async (from, to): Promise<CourseEvent[]> => {
            const events = readStore()[name];
            if (events === undefined) {
                throw new Error(`Sandbox calendar "${name}" does not exist`);
            }
            return events
                .map((event) => ({ ...event, start: new Date(event.start), end: new Date(event.end) }))
                .filter((event) => {
                    const day = toParisIsoDate(event.start);
                    return day >= from && day <= to;
                })
                .sort((a, b) => a.start.getTime() - b.start.getTime());
        },
    };
}
