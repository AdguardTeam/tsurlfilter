import { randomUUID } from 'node:crypto';
import {
    mkdirSync,
    renameSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import path from 'node:path';

/**
 * Atomic same-directory text file replacement for ignored local review files.
 */
export class AtomicTextFile {
    /**
     * Writes one text file through a same-directory temporary file and rename.
     *
     * @param destination Final destination path inside an ignored output directory.
     * @param text Exact file contents.
     */
    public static write(destination: string, text: string): void {
        const directory = path.dirname(destination);
        mkdirSync(directory, { recursive: true });
        const temporary = path.join(directory, `.tmp-${randomUUID()}`);
        try {
            writeFileSync(temporary, text, { encoding: 'utf8', flag: 'wx' });
            renameSync(temporary, destination);
        } finally {
            rmSync(temporary, { force: true });
        }
    }
}
