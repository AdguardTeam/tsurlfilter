/**
 * @file Writes `src/vocabulary/generated/` from the compatibility tables. With `--check`, it only compares the files.
 */

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ModifierVocabulary } from './vocabulary/modifier-vocabulary';

const PACKAGE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXTENSION = '.yml';

const modifiers = readdirSync(path.join(PACKAGE, 'src/compatibility-tables/modifiers'))
    .filter((file) => file.endsWith(EXTENSION))
    .map((file) => path.basename(file, EXTENSION));
const file = 'src/vocabulary/generated/modifiers.ts';
const text = new ModifierVocabulary(modifiers).generate();

if (!process.argv.includes('--check')) {
    writeFileSync(path.join(PACKAGE, file), text);
    console.log(`Written: ${file}`);
} else if (readFileSync(path.join(PACKAGE, file), 'utf8') !== text) {
    console.error(`${file} does not match the compatibility tables. Run \`pnpm generate:vocabulary\`.`);
    process.exitCode = 1;
}
