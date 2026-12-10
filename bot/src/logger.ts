// Loaded before config.ts in index.ts: read .env here so that LOG_LEVEL is honoured.
import "dotenv/config";
import { createLogger, format, transports, type Logger } from "winston";

const MAX_LOG_FILE_BYTES = 5 * 1024 * 1024;
const MAX_LOG_FILES = 5;

// Renders structured fields as key=value (values with spaces are quoted).
function formatFields(fields: Record<string, unknown>): string {
    return Object.entries(fields)
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => {
            const text = value instanceof Error ? value.message : typeof value === "string" ? value : JSON.stringify(value);
            return `${key}=${/[\s"=]/.test(text) ? JSON.stringify(text) : text}`;
        })
        .join(" ");
}

// One line per entry: "<time> LEVEL [module] message key=value ...", plus the stack trace of errors at error level.
const lineFormat = format.printf((info) => {
    const { level, message, timestamp, module, stack, ...fields } = info as Record<string, unknown>;
    const errorField = Object.values(fields).find((value): value is Error => value instanceof Error);
    const trace = level === "error" ? (errorField?.stack ?? (typeof stack === "string" ? stack : undefined)) : undefined;
    const rendered = formatFields(fields);
    return `${String(timestamp)} ${String(level).toUpperCase().padEnd(5)} [${String(module ?? "bot")}] ${String(message)}`
        + (rendered ? ` ${rendered}` : "")
        + (trace ? `\n${trace}` : "");
});

export const logger: Logger = createLogger({
    level: process.env.LOG_LEVEL || "info",
    format: format.combine(format.errors({ stack: true }), format.timestamp(), lineFormat),
    transports: [
        new transports.Console(),
        // Inside the data volume (var/), rotated to keep disk usage bounded.
        new transports.File({ filename: "var/logs/bot.log", maxsize: MAX_LOG_FILE_BYTES, maxFiles: MAX_LOG_FILES, tailable: true }),
    ],
});

// Logger tagging every entry with the module it comes from: moduleLogger("watch").info("...", { guild, group }).
export function moduleLogger(module: string): Logger {
    return logger.child({ module });
}
