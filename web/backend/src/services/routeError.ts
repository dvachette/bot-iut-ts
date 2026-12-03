// web/backend/src/services/routeError.ts
import type { Response } from "express";
import { DiscordAPIError, HTTPError } from "@discordjs/rest";
import { moduleLogger } from "@/logger";

const log = moduleLogger("api");

// Labels failures by origin: Discord (502) versus anything else, e.g. an unreadable data file (500).
export function sendRouteError(res: Response, error: unknown): void {
    if (error instanceof DiscordAPIError || error instanceof HTTPError) {
        log.warn("Discord API error", { guild: res.locals.guildId as string | undefined, error });
        res.status(502).json({ error: `Erreur de l'API Discord : ${error.message}` });
        return;
    }
    log.error("Route failed", { guild: res.locals.guildId as string | undefined, error: error instanceof Error ? error : new Error(String(error)) });
    res.status(500).json({ error: `Erreur interne : ${error instanceof Error ? error.message : String(error)}` });
}
