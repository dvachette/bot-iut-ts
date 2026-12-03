import express from "express";
import { commands } from "./commands";
import { config } from "./config";
import { logger } from "./logger";
import { client } from "./client";

const app = express();

// Docker healthcheck: healthy once connected to Discord.
app.get("/health", (_req, res) => {
    res.sendStatus(client.isReady() ? 200 : 503);
});

app.get("/internal/commands", (req, res) => {
    if (req.header("Authorization") !== `Bearer ${config.INTERNAL_API_SECRET}`) {
        return res.sendStatus(401);
    }
    res.json({ commands: Object.keys(commands) });
});

export function startInternalServer(): void {
    app.listen(config.INTERNAL_PORT, () => {
        logger.info(`Internal server listening on port ${config.INTERNAL_PORT}`);
    });
}