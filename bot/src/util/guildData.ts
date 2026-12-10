// bot/src/util/guildData.ts
import fs from "fs";
import { moduleLogger } from "../logger";

const log = moduleLogger("data");
import { DEFAULT_GUILD_SETTINGS, getGuildDataPath, type ResourceType } from "#/guildData";

export { getGuildDataPath, getGuildConfig, type ResourceType } from "#/guildData";

const DEFAULT_CONTENT: Readonly<Record<ResourceType, string>> = {
    permissions: JSON.stringify({}, null, 4),
    groups: JSON.stringify({}, null, 4),
    config: JSON.stringify(DEFAULT_GUILD_SETTINGS, null, 4),
    timetables: "groups: {}\n",
    rooms: JSON.stringify({}, null, 4),
    subscriptions: JSON.stringify({}, null, 4),
};

export function generateDefaultGuildData(guildId: string): void {
    const guildDir = `var/${guildId}`;
    if (!fs.existsSync(guildDir)) {
        fs.mkdirSync(guildDir, { recursive: true });
        log.info("Guild data directory created", { guild: guildId });
    }

    for (const resource of Object.keys(DEFAULT_CONTENT) as ResourceType[]) {
        const filePath: string = getGuildDataPath(guildId, resource);
        if (fs.existsSync(filePath)) {
            continue;
        }
        fs.writeFileSync(filePath, DEFAULT_CONTENT[resource]);
        log.info("Default data file created", { guild: guildId, resource });
    }
}