import express from "express";
import { commands } from "./commands";
import { config } from "./config";
import { moduleLogger } from "./logger";

const log = moduleLogger("internal");
import { client } from "./client";
import { watchGuild } from "./util/changeWatcher";
import { fetchCourseEvents } from "./sources";

const app = express();
app.use(express.json());

function isAuthorized(req: express.Request): boolean {
    return req.header("Authorization") === `Bearer ${config.INTERNAL_API_SECRET}`;
}

// Docker healthcheck: healthy once connected to Discord.
app.get("/health", (_req, res) => {
    res.sendStatus(client.isReady() ? 200 : 503);
});

app.get("/internal/commands", (req, res) => {
    if (!isAuthorized(req)) {
        return res.sendStatus(401);
    }
    res.json({ commands: Object.keys(commands) });
});

// Runs change detection now for one guild (web manager "run now" button), instead of waiting for the cron.
app.post("/internal/watch", async (req, res) => {
    if (!isAuthorized(req)) {
        return res.sendStatus(401);
    }
    const guildId: unknown = (req.body as { guildId?: unknown } | undefined)?.guildId;
    if (typeof guildId !== "string" || !client.guilds.cache.has(guildId)) {
        return res.status(400).json({ error: "unknown guildId" });
    }
    try {
        const outcome = await watchGuild(guildId, fetchCourseEvents, { force: true });
        if (outcome.status === "busy") {
            return res.status(409).json({ error: "Une vérification est déjà en cours pour ce serveur." });
        }
        res.json({ enabled: outcome.status === "done", results: outcome.status === "done" ? outcome.results : [] });
    } catch (error) {
        log.error("Manual change watch failed", { guild: guildId, error });
        res.status(500).json({ error: String(error) });
    }
});

export function startInternalServer(): void {
    app.listen(config.INTERNAL_PORT, () => {
        log.info("Internal server listening", { port: config.INTERNAL_PORT });
    });
}