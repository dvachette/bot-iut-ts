// shared/guildData.ts
import fs from "fs";
import { DEFAULT_GUILD_SETTINGS, type GuildSettings } from "./guildSettings";

export * from "./guildSettings";

const paths = {
    permissions: "permissions.json",
    groups: "groups.json",
    timetables: "edt.yaml",
    config: "config.json",
    rooms: "rooms.json",
    subscriptions: "subscriptions.json",
} as const;

export type ResourceType = keyof typeof paths;

export function getGuildDataPath(guildId: string, resource: ResourceType): string {
    return `var/${guildId}/${paths[resource]}`;
}

// Missing file or keys fall back to the defaults, so older config.json files keep working.
export function getGuildConfig(guildId: string): GuildSettings {
    const filePath = getGuildDataPath(guildId, "config");
    if (!fs.existsSync(filePath)) {
        return { ...DEFAULT_GUILD_SETTINGS };
    }
    const stored = JSON.parse(fs.readFileSync(filePath, "utf-8")) as Partial<GuildSettings>;
    return { ...DEFAULT_GUILD_SETTINGS, ...stored };
}
