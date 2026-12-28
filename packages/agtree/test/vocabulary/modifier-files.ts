/**
 * @file Reads the names of the modifiers from the files of the compatibility tables, without the generator.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import yaml from 'js-yaml';

import { PlatformExpressionEvaluator } from '../../src/compatibility-tables/platform-expression-evaluator';
import { listModifierFiles } from '../api/validator-v5';

/**
 * Part of a file for one or more products.
 */
interface ModifierSection {
    /**
     * Main name.
     */
    name?: string;

    /**
     * Other names.
     */
    aliases?: string[];
}

/**
 * Names of one modifier.
 */
export interface ModifierFile {
    /**
     * Name of the file, without the extension.
     */
    file: string;

    /**
     * Names for each product, as in `productNames`. The first one is the main name.
     */
    names: ReadonlyMap<string, readonly string[]>;
}

/**
 * Reads the names of one modifier.
 *
 * @param file Name of the file, without the extension.
 *
 * @returns Names for each product.
 */
function readModifierFile(file: string): ModifierFile {
    const url = new URL(`../../src/compatibility-tables/modifiers/${file}.yml`, import.meta.url);
    const { common, ...sections } = yaml.load(readFileSync(fileURLToPath(url), 'utf8')) as {
        [key: string]: ModifierSection | undefined;
    };
    const names = new Map<string, readonly string[]>();

    for (const [platforms, section] of Object.entries(sections)) {
        const { name, aliases } = { ...common, ...section };
        for (const platform of PlatformExpressionEvaluator.evaluate(platforms)) {
            names.set(platform.toString(), [name ?? '', ...(aliases ?? [])]);
        }
    }

    return { file, names };
}

/**
 * Reads the names of all modifiers.
 *
 * @returns Modifiers, sorted by the names of the files. The index of a modifier is its number.
 */
export function readModifierFiles(): ModifierFile[] {
    return listModifierFiles().sort().map(readModifierFile);
}
