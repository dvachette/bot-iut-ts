// shared/sandbox.ts — no Node imports: also used by the browser frontend.
// Sandbox calendars: hand-made timetables used instead of ADE to test the bot (test instance only).

export const SANDBOX_URL_PREFIX = "sandbox://";
const SANDBOX_NAME_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;
const MAX_CALENDARS = 50;
const MAX_EVENTS_PER_CALENDAR = 500;
const MAX_TEXT_LENGTH = 200;

export interface SandboxEvent {
    readonly uid: string;
    readonly start: string; // ISO 8601 instant
    readonly end: string;
    readonly title: string;
    readonly location: string;
    readonly teacher: string;
}

// Calendar name -> events
export type SandboxStore = Record<string, SandboxEvent[]>;

export function isValidSandboxName(name: string): boolean {
    return SANDBOX_NAME_PATTERN.test(name);
}

export function sandboxUrl(name: string): string {
    return `${SANDBOX_URL_PREFIX}${name}`;
}

// Calendar name of a sandbox URL, or null when the URL is not a (valid) sandbox URL.
export function parseSandboxUrl(url: string): string | null {
    if (!url.startsWith(SANDBOX_URL_PREFIX)) {
        return null;
    }
    const name = url.slice(SANDBOX_URL_PREFIX.length);
    return isValidSandboxName(name) ? name : null;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isInstant(value: unknown): value is string {
    return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function isShortText(value: unknown): value is string {
    return typeof value === "string" && value.length <= MAX_TEXT_LENGTH;
}

export function validateSandboxStore(raw: unknown): string | null {
    if (!isPlainObject(raw)) {
        return "Le corps doit être un objet.";
    }
    const calendars = Object.entries(raw);
    if (calendars.length > MAX_CALENDARS) {
        return `Pas plus de ${MAX_CALENDARS} calendriers.`;
    }
    for (const [name, events] of calendars) {
        if (!isValidSandboxName(name)) {
            return `Nom de calendrier invalide : "${name}" (lettres, chiffres, _ et -, 32 caractères max).`;
        }
        if (!Array.isArray(events) || events.length > MAX_EVENTS_PER_CALENDAR) {
            return `"${name}" doit contenir une liste d'au plus ${MAX_EVENTS_PER_CALENDAR} cours.`;
        }
        const uids = new Set<string>();
        for (const [index, event] of events.entries()) {
            const where = `"${name}", cours n°${index + 1}`;
            if (!isPlainObject(event)) {
                return `${where} : format invalide.`;
            }
            const { uid, start, end, title, location, teacher } = event;
            if (typeof uid !== "string" || uid.length === 0 || uid.length > 100 || uids.has(uid)) {
                return `${where} : identifiant manquant ou en double.`;
            }
            uids.add(uid);
            if (!isInstant(start) || !isInstant(end) || Date.parse(end) <= Date.parse(start)) {
                return `${where} : horaires invalides (la fin doit être après le début).`;
            }
            if (!isShortText(title) || title.trim().length === 0) {
                return `${where} : intitulé manquant.`;
            }
            if (!isShortText(location) || !isShortText(teacher)) {
                return `${where} : salle ou enseignant invalide.`;
            }
        }
    }
    return null;
}
