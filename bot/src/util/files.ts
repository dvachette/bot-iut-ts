import fs from "fs";
import path from "path";

// Writes to a temporary file then renames it: readers (bot or web) never see a half-written file.
export function writeAtomic(filePath: string, content: string): void {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, content, "utf-8");
    fs.renameSync(tmpPath, filePath);
}
