import logger from '../../../config/logger';
import { parseCsv } from '../utils/csv.util';

const ALLOWED_SHEET_PATH_RE = /^\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/;
const MAX_REDIRECTS = 5;

function isAllowedGoogleHost(hostname: string): boolean {
    return hostname === 'docs.google.com' || hostname.endsWith('.googleusercontent.com');
}

export class GoogleSheetsService {
    /**
     * Fetch CSV data from a public Google Sheets export link
     * @param url Public Google Sheets URL (can be regular or export link)
     */
    static async fetchCsvData(url: string): Promise<any[]> {
        try {
            let parsed: URL;
            try {
                parsed = new URL(url);
            } catch {
                throw new Error('Invalid Google Sheets URL');
            }

            if (parsed.protocol !== 'https:' || parsed.hostname !== 'docs.google.com') {
                throw new Error('Only https://docs.google.com/spreadsheets/d/... URLs are allowed');
            }

            const match = parsed.pathname.match(ALLOWED_SHEET_PATH_RE);
            if (!match) {
                throw new Error('Invalid Google Sheets URL path');
            }

            const sheetId = match[1];
            const exportUrl = new URL(`https://docs.google.com/spreadsheets/d/${sheetId}/export`);
            exportUrl.searchParams.set('format', 'csv');
            const gid = parsed.searchParams.get('gid');
            if (gid && /^\d+$/.test(gid)) {
                exportUrl.searchParams.set('gid', gid);
            }

            let currentUrl = exportUrl.toString();
            let response: Response | null = null;
            for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
                response = await fetch(currentUrl, { redirect: 'manual', signal: AbortSignal.timeout(10_000) });
                if (response.status >= 300 && response.status < 400) {
                    const location = response.headers.get('location');
                    if (!location) {
                        throw new Error('Redirect response missing Location header');
                    }
                    const nextUrl = new URL(location, currentUrl);
                    if (nextUrl.protocol !== 'https:' || !isAllowedGoogleHost(nextUrl.hostname)) {
                        throw new Error('Blocked redirect outside Google Sheets domains');
                    }
                    currentUrl = nextUrl.toString();
                    continue;
                }
                break;
            }

            if (!response || (response.status >= 300 && response.status < 400)) {
                throw new Error('Too many redirects while fetching Google Sheet');
            }
            if (!response.ok) {
                throw new Error(`Failed to fetch Google Sheet: ${response.statusText}`);
            }

            const MAX_CSV_BYTES = 5 * 1024 * 1024;
            const contentLength = Number(response.headers.get('content-length') || 0);
            if (contentLength > MAX_CSV_BYTES) {
                throw new Error('Google Sheet exceeds 5 MB size limit');
            }
            const reader = response.body?.getReader();
            let csvText: string;
            if (reader) {
                const chunks: Uint8Array[] = [];
                let total = 0;
                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    total += value.byteLength;
                    if (total > MAX_CSV_BYTES) {
                        await reader.cancel();
                        throw new Error('Google Sheet exceeds 5 MB size limit');
                    }
                    chunks.push(value);
                }
                csvText = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
            } else {
                csvText = await response.text();
                if (Buffer.byteLength(csvText, 'utf8') > MAX_CSV_BYTES) {
                    throw new Error('Google Sheet exceeds 5 MB size limit');
                }
            }
            return parseCsv(csvText);
        } catch (error) {
            logger.error('Google Sheets fetch error:', error);
            throw error;
        }
    }
}
