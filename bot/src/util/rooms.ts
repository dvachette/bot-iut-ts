import fs from "fs";
import type { CourseEvent } from "#/courseEvent";
import type { RoomMap } from "#/rooms";
import { getGuildDataPath } from "./guildData";

export function getRooms(guildId: string): RoomMap {
    const filePath = getGuildDataPath(guildId, "rooms");
    if (!fs.existsSync(filePath)) {
        return {};
    }
    return JSON.parse(fs.readFileSync(filePath, "utf-8")) as RoomMap;
}

export type RoomAvailability =
    | { readonly free: true; readonly until: Date | null }
    | { readonly free: false; readonly currentEvent: CourseEvent };

// Whether a room is free at a given instant, and until when (null: no more course that day).
export function computeAvailability(events: readonly CourseEvent[], at: Date): RoomAvailability {
    const time = at.getTime();
    const current = events.find((event) => event.start.getTime() <= time && time < event.end.getTime());
    if (current !== undefined) {
        return { free: false, currentEvent: current };
    }
    const next = events
        .filter((event) => event.start.getTime() > time)
        .sort((a, b) => a.start.getTime() - b.start.getTime())[0];
    return { free: true, until: next?.start ?? null };
}
