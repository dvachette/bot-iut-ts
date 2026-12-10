// web/backend/src/routes/internal.ts
import { Router } from "express";
import { timingSafeEqual } from "node:crypto";
import { config } from "@/config";
import { registerToken } from "@/tokenStore";
import { moduleLogger } from "@/logger";

const log = moduleLogger("tokens");

const ONE_HOUR_MS = 60 * 60 * 1000;

export const internalRouter: Router = Router();

function isAuthorized(header: string | undefined): boolean {
    const expected = Buffer.from(`Bearer ${config.INTERNAL_API_SECRET}`);
    const received = Buffer.from(header ?? "");
    return received.length === expected.length && timingSafeEqual(received, expected);
}

// Appelé par le bot, pas par le frontend
internalRouter.post("/tokens", (req, res) => {
    if (!isAuthorized(req.header("Authorization"))) {
        res.sendStatus(401);
        return;
    }

    const { token, guildId } = req.body as { token?: string; guildId?: string };
    if (!token || !guildId) {
        res.status(400).json({ error: "token and guildId are required" });
        return;
    }

    registerToken(token, guildId, ONE_HOUR_MS);
    log.info("Web link registered", { guild: guildId });
    res.sendStatus(201);
});