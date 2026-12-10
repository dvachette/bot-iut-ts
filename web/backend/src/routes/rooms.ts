// web/backend/src/routes/rooms.ts
import { Router } from "express";
import { getGuildDataPath } from "#/guildData";
import { validateRooms, type RoomMap } from "#/rooms";
import { readJsonFile, writeAtomic } from "@/services/guildFiles";
import { config } from "@/config";

export const roomsRouter: Router = Router();

roomsRouter.get("/", (_req, res) => {
    const guildId = res.locals.guildId as string;
    try {
        res.json({ rooms: readJsonFile<RoomMap>(getGuildDataPath(guildId, "rooms"), {}) });
    } catch (error) {
        res.status(500).json({ error: `Lecture impossible : ${String(error)}` });
    }
});

roomsRouter.put("/", (req, res) => {
    const guildId = res.locals.guildId as string;
    const error: string | null = validateRooms(req.body, { allowSandbox: config.SANDBOX_ENABLED });
    if (error !== null) {
        res.status(400).json({ error });
        return;
    }
    try {
        writeAtomic(getGuildDataPath(guildId, "rooms"), JSON.stringify(req.body, null, 4));
        res.sendStatus(204);
    } catch (writeError) {
        res.status(500).json({ error: `Écriture impossible : ${String(writeError)}` });
    }
});
