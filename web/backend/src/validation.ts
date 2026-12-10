// web/backend/src/validation.ts
export type PermissionMap = Record<string, string[]>;
export type BroadcastMap = Record<string, string[]>;

import { WATCH_HORIZON_MAX_DAYS, WATCH_HORIZON_MIN_DAYS, type GuildSettings } from "#/guildData";

export type { GuildSettings };

type SettingKind = "role" | "boolean" | "horizon";

const SETTINGS_KINDS: Readonly<Record<keyof GuildSettings, SettingKind>> = {
    adminRoleId: "role",
    noClassRoleId: "role",
    watchChanges: "boolean",
    watchHorizonDays: "horizon",
    watchMentionRole: "boolean",
};

function isSettingKey(key: string): key is keyof GuildSettings {
    return Object.prototype.hasOwnProperty.call(SETTINGS_KINDS, key);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
    return Array.isArray(value) && value.every((item) => typeof item === "string");
}

export function validatePermissions(
    raw: unknown,
    commandNames: ReadonlySet<string>,
    roleIds: ReadonlySet<string>,
): string | null {
    if (!isPlainObject(raw)) {
        return "Le corps doit être un objet.";
    }
    for (const [command, roles] of Object.entries(raw)) {
        if (!commandNames.has(command)) {
            return `Commande inconnue : ${command}.`;
        }
        if (!isStringArray(roles)) {
            return `"${command}" doit être un tableau d'identifiants de rôle.`;
        }
        const missing: string | undefined = roles.find((id) => !roleIds.has(id));
        if (missing !== undefined) {
            return `"${command}" référence un rôle introuvable : ${missing}.`;
        }
    }
    return null;
}

export function validateBroadcasts(raw: unknown, channelIds: ReadonlySet<string>): string | null {
    if (!isPlainObject(raw)) {
        return "Le corps doit être un objet.";
    }
    for (const [group, channels] of Object.entries(raw)) {
        if (group.length === 0) {
            return "Un nom de groupe ne peut pas être vide.";
        }
        if (!isStringArray(channels)) {
            return `"${group}" doit être un tableau d'identifiants de salon.`;
        }
        const missing: string | undefined = channels.find((id) => !channelIds.has(id));
        if (missing !== undefined) {
            return `"${group}" référence un salon introuvable : ${missing}.`;
        }
    }
    return null;
}

export function validateSettings(raw: unknown, roleIds: ReadonlySet<string>): string | null {
    if (!isPlainObject(raw)) {
        return "Le corps doit être un objet.";
    }
    for (const [key, value] of Object.entries(raw)) {
        if (!isSettingKey(key)) {
            return `Champ inconnu : ${key}.`;
        }
        switch (SETTINGS_KINDS[key]) {
            case "role":
                if (typeof value !== "string") {
                    return `"${key}" doit être une chaîne.`;
                }
                if (value !== "" && !roleIds.has(value)) {
                    return `"${key}" référence un rôle introuvable : ${value}.`;
                }
                break;
            case "boolean":
                if (typeof value !== "boolean") {
                    return `"${key}" doit être un booléen.`;
                }
                break;
            case "horizon":
                if (!Number.isInteger(value) || (value as number) < WATCH_HORIZON_MIN_DAYS || (value as number) > WATCH_HORIZON_MAX_DAYS) {
                    return `"${key}" doit être un entier entre ${WATCH_HORIZON_MIN_DAYS} et ${WATCH_HORIZON_MAX_DAYS}.`;
                }
                break;
        }
    }
    return null;
}
