import fs from 'fs';
import https from 'https';
import { getEdtGroups } from './getGroups';
import { getRangeStart, getRangeEnd, type TimetableRange } from './dateSet';
import { logger } from '../logger';

export function downloadICS(url: string, destination: string): Promise<void> {
    return new Promise((resolve, reject) => {
        const file = fs.createWriteStream(destination);
        logger.info(`Downloading ICS file from ${url} to ${destination}`);
        https.get(url, (response) => {
            if (response.statusCode !== 200) {
                file.close();
                fs.unlink(destination, () => { });
                logger.error(`Failed to download file at ${url}, ERROR: ${response.statusCode}`);
                return reject(new Error(`Failed to download file: ${response.statusCode}`));
            }

            response.pipe(file);

            file.on('finish', () => {
                logger.info(`ICS file downloaded successfully to ${destination}`);
                file.close();
                resolve();
            });

            file.on('error', (err) => {
                logger.error(`Error writing file to ${destination}: ${err.message}`);
                file.close();
                fs.unlink(destination, () => { });
                reject(err);
            });
        }).on('error', (err) => {
            logger.error(`Error downloading file from ${url}: ${err.message}`);
            file.close();
            fs.unlink(destination, () => { });
            reject(err);
        });
    });
}

// Each run gets its own directory so that concurrent runs for the same range
// (cron and manual command) never delete each other's files.
export function createRangeDir(range: TimetableRange, reference: Date, guildId: string): string {
    const isoDate = reference.toISOString().slice(0, 10);
    const parent = `edt/adhoc/${guildId}`;
    fs.mkdirSync(parent, { recursive: true });
    const dir = fs.mkdtempSync(`${parent}/${range}-${isoDate}-`);
    logger.info(`Created directory ${dir}`);
    return dir;
}

export async function downloadRangeICS(range: TimetableRange, reference: Date, guildId: string): Promise<string> {
    const groups = getEdtGroups(guildId);

    logger.info(`Downloading ICS files for ${range} (${reference.toISOString().slice(0, 10)}) for guild ${guildId} for groups: ${Object.keys(groups).join(', ')}`);

    const dir = createRangeDir(range, reference, guildId);

    const start = getRangeStart(range, reference);
    const end = getRangeEnd(range, reference);

    for (const group in groups) {
        const link = groups[group].edturl.toString()
            .replace("START", start.toISOString().slice(0, 10))
            .replace("END", end.toISOString().slice(0, 10));

        const dest = `${dir}/${group}.ics`;

        try {
            await downloadICS(link, dest);
            logger.info(`ICS file for ${group} downloaded successfully.`);
        } catch (err) {
            logger.error(`Échec du téléchargement pour ${group} :`, err);
        }
    }

    return dir;
}

export function cleanupRangeDir(dir: string): void {
    fs.rm(dir, { recursive: true, force: true }, (err) => {
        if (err) {
            logger.error(`Failed to clean up directory ${dir}: ${err.message}`);
        } else {
            logger.info(`Cleaned up directory ${dir}`);
        }
    });
}