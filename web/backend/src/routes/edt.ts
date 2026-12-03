// web/backend/src/routes/edt.ts
import { Router } from "express";
import { sendRouteError } from "@/services/routeError";
import fs from "fs";
import YAML from "yaml";
import { getGuildDataPath } from "#/guildData";
import { isValidEdtUrl, toEdtUrlTemplate, validateEdtConfig, type EdtConfig } from "#/edtConfig";
import { parseSandboxUrl } from "#/sandbox";
import { readSandboxStore } from "#/sandboxStore";
import { config } from "@/config";
import { fetchChannelOptions, fetchRoleOptions } from "@/services/discord";
import { writeAtomic } from "@/services/guildFiles";

export const edtRouter: Router = Router();

function readGroups(filePath: string): EdtConfig["groups"] {
    if (!fs.existsSync(filePath)) {
        return {};
    }
    const parsed = YAML.parse(fs.readFileSync(filePath, "utf-8")) as EdtConfig | null;
    return parsed?.groups ?? {};
}


edtRouter.get("/", async (_req, res) => {
    const guildId = res.locals.guildId as string;
    try {
        const [channels, roles] = await Promise.all([fetchChannelOptions(guildId), fetchRoleOptions(guildId)]);
        res.json({ groups: readGroups(getGuildDataPath(guildId, "timetables")), channels, roles });
    } catch (error) {
        sendRouteError(res, error);
    }
});

edtRouter.put("/", async (req, res) => {
    const guildId = res.locals.guildId as string;
    try {
        const [channels, roles] = await Promise.all([fetchChannelOptions(guildId), fetchRoleOptions(guildId)]);
        const error: string | null = validateEdtConfig(
            req.body,
            new Set(roles.map((r) => r.id)),
            new Set(channels.map((c) => c.id)),
            { allowSandbox: config.SANDBOX_ENABLED },
        );
        if (error !== null) {
            res.status(400).json({ error });
            return;
        }
        const { groups } = req.body as EdtConfig;
        writeAtomic(getGuildDataPath(guildId, "timetables"), YAML.stringify({ groups }));
        res.sendStatus(204);
    } catch (error) {
        sendRouteError(res, error);
    }
});
const TEST_FETCH_TIMEOUT_MS = 10_000;

function currentWeek(): { from: string; to: string } {
    const now = new Date();
    const weekday = now.getUTCDay(); // 0 = Sunday
    const monday = new Date(now);
    monday.setUTCDate(now.getUTCDate() + (weekday === 0 ? -6 : 1 - weekday));
    const sunday = new Date(monday);
    sunday.setUTCDate(monday.getUTCDate() + 6);
    return { from: monday.toISOString().slice(0, 10), to: sunday.toISOString().slice(0, 10) };
}

// Downloads the current week of a timetable URL to check that it works.
edtRouter.post("/test", async (req, res) => {
    const raw: unknown = (req.body as { url?: unknown } | undefined)?.url;
    const template = typeof raw === "string" ? toEdtUrlTemplate(raw) : "";
    // Only the expected ADE URL format is fetched: never an arbitrary user-provided URL.
    if (!isValidEdtUrl(template, { allowSandbox: config.SANDBOX_ENABLED })) {
        res.status(400).json({ error: "L'URL ne correspond pas au format attendu." });
        return;
    }
    const { from, to } = currentWeek();

    const sandboxName = parseSandboxUrl(template);
    if (sandboxName !== null) {
        const events = readSandboxStore()[sandboxName];
        if (events === undefined) {
            res.status(404).json({ error: `Le calendrier bac à sable "${sandboxName}" n'existe pas.` });
            return;
        }
        const inWeek = events.filter((event) => event.start.slice(0, 10) >= from && event.start.slice(0, 10) <= to);
        res.json({ events: inWeek.length, from, to });
        return;
    }

    try {
        const response = await fetch(template.replace("START", from).replace("END", to), {
            signal: AbortSignal.timeout(TEST_FETCH_TIMEOUT_MS),
        });
        if (!response.ok) {
            res.status(502).json({ error: `ADE a répondu HTTP ${response.status}.` });
            return;
        }
        const body = await response.text();
        if (!body.includes("BEGIN:VCALENDAR")) {
            res.status(502).json({ error: "La réponse d'ADE n'est pas un calendrier." });
            return;
        }
        res.json({ events: body.split("BEGIN:VEVENT").length - 1, from, to });
    } catch (error) {
        res.status(502).json({ error: `ADE injoignable : ${String(error)}` });
    }
});
