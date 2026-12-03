// shared/rooms.ts — no Node imports: also used by the browser frontend.
import { isValidEdtUrl, type EdtUrlOptions } from "./edtConfig";

// Room name -> ADE iCalendar URL template (with START and END placeholders).
export type RoomMap = Record<string, string>;

const ROOM_NAME_PATTERN = /^[\p{L}\p{N} _.-]{1,32}$/u;
export const MAX_ROOMS = 100;

export function validateRooms(raw: unknown, options: EdtUrlOptions = {}): string | null {
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
        return "Le corps doit être un objet.";
    }
    const entries = Object.entries(raw as Record<string, unknown>);
    if (entries.length > MAX_ROOMS) {
        return `Pas plus de ${MAX_ROOMS} salles.`;
    }
    for (const [name, url] of entries) {
        if (!ROOM_NAME_PATTERN.test(name) || name.trim() !== name) {
            return `Le nom de salle "${name}" est invalide (32 caractères max : lettres, chiffres, espaces, _ . -).`;
        }
        if (typeof url !== "string" || !isValidEdtUrl(url, options)) {
            return `La salle "${name}" : l'URL ne correspond pas au format attendu.`;
        }
    }
    return null;
}
