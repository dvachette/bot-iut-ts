// web/backend/src/routes/sandbox.ts
// Hand-made timetables (sandbox://<name>) to test the bot without ADE. Test instances only.
import { Router, type NextFunction, type Request, type Response } from "express";
import { validateSandboxStore } from "#/sandbox";
import { SANDBOX_STORE_PATH, readSandboxStore } from "#/sandboxStore";
import { config } from "@/config";
import { writeAtomic } from "@/services/guildFiles";
import { sendRouteError } from "@/services/routeError";

export const sandboxRouter: Router = Router();

sandboxRouter.use((_req: Request, res: Response, next: NextFunction): void => {
    if (!config.SANDBOX_ENABLED) {
        res.status(404).json({ error: "Le bac à sable n'est pas activé sur cette instance (SANDBOX_ENABLED)." });
        return;
    }
    next();
});

sandboxRouter.get("/", (_req, res) => {
    try {
        res.json({ calendars: readSandboxStore() });
    } catch (error) {
        sendRouteError(res, error);
    }
});

sandboxRouter.put("/", (req, res) => {
    const error: string | null = validateSandboxStore(req.body);
    if (error !== null) {
        res.status(400).json({ error });
        return;
    }
    try {
        writeAtomic(SANDBOX_STORE_PATH, JSON.stringify(req.body, null, 2));
        res.sendStatus(204);
    } catch (writeError) {
        sendRouteError(res, writeError);
    }
});

// Asks the bot to run change detection now for this guild, instead of waiting for the cron.
sandboxRouter.post("/watch", async (_req, res) => {
    const guildId = res.locals.guildId as string;
    try {
        const response = await fetch(`http://bot:${config.INTERNAL_PORT}/internal/watch`, {
            method: "POST",
            headers: { Authorization: `Bearer ${config.INTERNAL_API_SECRET}`, "Content-Type": "application/json" },
            body: JSON.stringify({ guildId }),
        });
        if (!response.ok) {
            res.status(502).json({ error: `Le bot a répondu HTTP ${response.status}.` });
            return;
        }
        res.json(await response.json());
    } catch (error) {
        res.status(502).json({ error: `Bot injoignable : ${String(error)}` });
    }
});
