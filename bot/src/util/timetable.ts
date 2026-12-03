const TIME_ZONE = "Europe/Paris";

const isoDateFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
});

// Calendar date (YYYY-MM-DD) of an instant, as seen in Paris.
export function toParisIsoDate(date: Date): string {
    return isoDateFormatter.format(date);
}

export function addDays(isoDate: string, days: number): string {
    const date = new Date(`${isoDate}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
}

// Monday of the week containing the given calendar date.
export function mondayOf(isoDate: string): string {
    const weekday = new Date(`${isoDate}T12:00:00Z`).getUTCDay(); // 0 = Sunday
    return addDays(isoDate, weekday === 0 ? -6 : 1 - weekday);
}

const offsetFormatter = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, timeZoneName: "longOffset" });

// Offset of Paris from UTC at a given instant, in minutes ("GMT+01:00" -> 60).
function parisOffsetMinutes(instant: Date): number {
    const name = offsetFormatter.formatToParts(instant).find((part) => part.type === "timeZoneName")?.value ?? "GMT";
    const match = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
    if (match === null) {
        return 0;
    }
    const minutes = Number(match[2]) * 60 + Number(match[3]);
    return match[1] === "-" ? -minutes : minutes;
}

// Instant of a Paris wall-clock time ("2026-12-01", "14:30").
export function parisDateTimeToInstant(isoDate: string, time: string): Date {
    const asUtc = new Date(`${isoDate}T${time}:00Z`);
    const firstGuess = new Date(asUtc.getTime() - parisOffsetMinutes(asUtc) * 60_000);
    // Re-evaluate the offset at the guessed instant to be right around DST changes.
    return new Date(asUtc.getTime() - parisOffsetMinutes(firstGuess) * 60_000);
}
