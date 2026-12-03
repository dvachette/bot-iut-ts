// web/backend/src/logger.ts — same line format as the bot: "<time> LEVEL [module] message key=value ...".
import dotenv from "dotenv";

// Loaded here too so that LOG_LEVEL is known whatever the import order. quiet: no startup banner.
dotenv.config({ quiet: true });
const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 } as const;
type Level = keyof typeof LEVELS;

const configuredLevel: Level = (process.env.LOG_LEVEL as Level | undefined) ?? "info";
const threshold: number = LEVELS[configuredLevel] ?? LEVELS.info;

function formatFields(fields: Record<string, unknown>): string {
    return Object.entries(fields)
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => {
            const text = value instanceof Error ? value.message : typeof value === "string" ? value : JSON.stringify(value);
            return `${key}=${/[\s"=]/.test(text) ? JSON.stringify(text) : text}`;
        })
        .join(" ");
}

export interface Logger {
    error(message: string, fields?: Record<string, unknown>): void;
    warn(message: string, fields?: Record<string, unknown>): void;
    info(message: string, fields?: Record<string, unknown>): void;
    debug(message: string, fields?: Record<string, unknown>): void;
}

export function moduleLogger(module: string): Logger {
    const write = (level: Level, message: string, fields: Record<string, unknown> = {}): void => {
        if (LEVELS[level] > threshold) {
            return;
        }
        const rendered = formatFields(fields);
        const errorField = Object.values(fields).find((value): value is Error => value instanceof Error);
        const trace = level === "error" && errorField?.stack ? `\n${errorField.stack}` : "";
        const line = `${new Date().toISOString()} ${level.toUpperCase().padEnd(5)} [${module}] ${message}${rendered ? ` ${rendered}` : ""}${trace}`;
        (level === "error" || level === "warn" ? console.error : console.log)(line);
    };
    return {
        error: (message, fields) => write("error", message, fields),
        warn: (message, fields) => write("warn", message, fields),
        info: (message, fields) => write("info", message, fields),
        debug: (message, fields) => write("debug", message, fields),
    };
}
