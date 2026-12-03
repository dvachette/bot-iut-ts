// web/backend/src/routes/settings.ts
import { Router } from "express";
import { DEFAULT_GUILD_SETTINGS, getGuildDataPath } from "#/guildData";
import { fetchRoleOptions } from "@/services/discord";
import { readJsonFile, writeAtomic } from "@/services/guildFiles";
import { validateSettings, type GuildSettings } from "@/validation";

export const settingsRouter: Router = Router();

settingsRouter.get("/", async (_req, res) => {
    const guildId = res.locals.guildId as string;
    try {
        const roles = await fetchRoleOptions(guildId);
        const stored = readJsonFile<Partial<GuildSettings>>(getGuildDataPath(guildId, "config"), {});
        const settings: GuildSettings = { ...DEFAULT_GUILD_SETTINGS, ...stored };
        res.json({ settings, roles });
    } catch (error) {
        res.status(502).json({ error: `Discord API error: ${String(error)}` });
    }
});

settingsRouter.put("/", async (req, res) => {
    const guildId = res.locals.guildId as string;
    try {
        const roles = await fetchRoleOptions(guildId);
        const error: string | null = validateSettings(req.body, new Set(roles.map((r) => r.id)));
        if (error !== null) {
            res.status(400).json({ error });
            return;
        }
        const filePath: string = getGuildDataPath(guildId, "config");
        const current = readJsonFile<Partial<GuildSettings>>(filePath, {});
        writeAtomic(filePath, JSON.stringify({ ...DEFAULT_GUILD_SETTINGS, ...current, ...(req.body as Partial<GuildSettings>) }, null, 4));
        res.sendStatus(204);
    } catch (error) {
        res.status(502).json({ error: `Discord API error: ${String(error)}` });
    }
});