// Loaded before config.ts in index.ts: read .env here so that LOG_LEVEL is honoured.
import "dotenv/config";
import { createLogger, format, transports } from "winston";

const MAX_LOG_FILE_BYTES = 5 * 1024 * 1024;
const MAX_LOG_FILES = 5;

export const logger = createLogger({
    level: process.env.LOG_LEVEL || "info",
    format: format.combine(
        format.errors({ stack: true }),
        format.timestamp(),
        format.printf(({ level, message, timestamp, stack }) => {
            const detail = typeof stack === "string" ? `\n${stack}` : "";
            return `[${timestamp}] ${level}: ${message}${detail}`;
        })
    ),
    transports: [
        new transports.Console(),
        // Inside the data volume (var/), rotated to keep disk usage bounded.
        new transports.File({ filename: "var/logs/bot.log", maxsize: MAX_LOG_FILE_BYTES, maxFiles: MAX_LOG_FILES, tailable: true }),
    ]
});
