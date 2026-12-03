// web/backend/src/services/routeError.ts
import type { Response } from "express";
import { DiscordAPIError, HTTPError } from "@discordjs/rest";

// Labels failures by origin: Discord (502) versus anything else, e.g. an unreadable data file (500).
export function sendRouteError(res: Response, error: unknown): void {
    if (error instanceof DiscordAPIError || error instanceof HTTPError) {
        res.status(502).json({ error: `Erreur de l'API Discord : ${error.message}` });
        return;
    }
    console.error(error);
    res.status(500).json({ error: `Erreur interne : ${error instanceof Error ? error.message : String(error)}` });
}
