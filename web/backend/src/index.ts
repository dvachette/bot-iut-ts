// web/backend/src/index.ts
import express from "express";
import { config } from "@/config";
import { tokenAuth } from "@/middleware/tokenAuth";
import { internalRouter } from "@/routes/internal";
import { commandsRouter } from "@/routes/commands";
import { edtRouter } from "@/routes/edt";
import { permissionsRouter } from "@/routes/permissions";
import { broadcastsRouter } from "@/routes/broadcasts";
import { settingsRouter } from "@/routes/settings";
import { roomsRouter } from "@/routes/rooms";
import { sessionRouter } from "@/routes/session";
import { sandboxRouter } from "@/routes/sandbox";
import path from "node:path"
import { moduleLogger } from "@/logger";

const log = moduleLogger("web");
const requestLog = moduleLogger("http");

// The access token is a 64-character hex string: never write it to the logs.
function maskToken(url: string): string {
    return url.replace(/[0-9a-f]{64}/gi, "***");
}

const app: express.Express = express();
app.disable("x-powered-by");

// The access token is in the URL: never leak it through the Referer header.
app.use((_req: express.Request, res: express.Response, next: express.NextFunction): void => {
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    );
    next();
});
// One line per API request (static files and healthchecks at debug level).
app.use((req: express.Request, res: express.Response, next: express.NextFunction): void => {
    const startedAt = Date.now();
    res.on("finish", () => {
        const fields = { method: req.method, path: maskToken(req.originalUrl), status: res.statusCode, durationMs: Date.now() - startedAt };
        const isApi = req.originalUrl.startsWith("/api/") || req.originalUrl.startsWith("/internal/");
        if (res.statusCode >= 500) {
            requestLog.warn("Request failed", fields);
        } else if (isApi) {
            requestLog.info("Request", fields);
        } else {
            requestLog.debug("Request", fields);
        }
    });
    next();
});
app.use(express.json());

// Docker healthcheck
app.get("/healthz", (_req: express.Request, res: express.Response): void => {
    res.sendStatus(200);
});

app.use("/internal", internalRouter);

// tokenAuth doit rester AVANT toutes les routes /api/:token/*
app.use("/api/:token", tokenAuth);
app.use("/api/:token/commands", commandsRouter);
app.use("/api/:token/edt", edtRouter);
app.use("/api/:token/permissions", permissionsRouter);
app.use("/api/:token/broadcasts", broadcastsRouter);
app.use("/api/:token/settings", settingsRouter);
app.use("/api/:token/rooms", roomsRouter);
app.use("/api/:token/session", sessionRouter);
app.use("/api/:token/sandbox", sandboxRouter);

const PUBLIC_DIR: string = path.resolve(process.cwd(), "public");

app.use(express.static(PUBLIC_DIR));
app.get("/:token", (_req: express.Request, res: express.Response): void => {
    res.sendFile("index.html", { root: PUBLIC_DIR });
});

// Unexpected errors (malformed JSON body, unreadable file...) as JSON instead of an HTML page.
app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction): void => {
    const status = typeof error === "object" && error !== null && "status" in error && typeof error.status === "number" ? error.status : 500;
    if (status === 500) {
        log.error("Unhandled error", { path: maskToken(_req.originalUrl), error: error instanceof Error ? error : new Error(String(error)) });
    }
    res.status(status).json({ error: status === 500 ? "Erreur interne du serveur." : String(error) });
});

app.listen(config.SERVER_PORT, () => {
    log.info("Web manager listening", { port: config.SERVER_PORT, sandbox: config.SANDBOX_ENABLED });
});