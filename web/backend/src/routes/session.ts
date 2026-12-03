// web/backend/src/routes/session.ts
import { Router } from "express";
import { getEntry, releaseLock } from "@/tokenStore";
import { fetchGuildName } from "@/services/discord";
import { config } from "@/config";

export const sessionRouter: Router = Router({ mergeParams: true });

sessionRouter.get("/", async (req, res) => {
    const { token } = req.params as { token: string };
    const entry = getEntry(token);
    if (!entry) {
        res.status(404).json({ error: "invalid or expired token" });
        return;
    }
    let guildName: string | null = null;
    try {
        guildName = await fetchGuildName(entry.guildId);
    } catch {
        // The name is only cosmetic: the page works without it.
    }
    res.json({ guildName, expiresAt: new Date(entry.expiresAt).toISOString(), sandbox: config.SANDBOX_ENABLED });
});

sessionRouter.delete("/", (req, res) => {
    const { token } = req.params as { token: string };
    releaseLock(token, req.header("X-Session-Id") ?? "");
    res.sendStatus(204);
});
