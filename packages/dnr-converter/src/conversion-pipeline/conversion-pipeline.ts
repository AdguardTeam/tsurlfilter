/**
 * @file Shared scan and convert step of the source-map flow: filters are
 * scanned into network rules and the scanned rules are converted into
 * declarative rules.
 */

import { type IFilter } from '../filter/types';
import { type FilterConverterOptions } from '../filter-converter/filter-converter-options';
import { type ConvertedRules } from '../rule-converters';
import { RulesConverter } from '../rule-converters/rules-converter';
import { RulesScanner, type ScanFiltersOptions, type ScannedFilter } from '../rules-scanner';

/**
 * Result of scanning filters and converting the scanned rules.
 */
export type ScanAndConvertResult = {
    /**
     * Errors of scanning the filters.
     */
    errors: Error[];

    /**
     * Scanned filters with their network rules.
     */
    scannedFilters: ScannedFilter[];

    /**
     * Converted declarative rules, source map values and conversion errors.
     */
    convertedRules: ConvertedRules;
};

/**
 * Steps of the source-map conversion pipeline shared by the converter and the
 * on-demand source table rebuild.
 */
export class ConversionPipeline {
    /**
     * Scans filters into network rules and converts the scanned rules in the
     * source-map flow.
     *
     * @param filters Filters to scan and convert.
     * @param scanOptions Options of {@link RulesScanner.scanFilters}.
     * @param converterOptions Options of the conversion.
     *
     * @returns Scanned filters, converted rules and scan errors.
     */
    public static async scanAndConvert(
        filters: IFilter[],
        scanOptions: ScanFiltersOptions,
        converterOptions: FilterConverterOptions,
    ): Promise<ScanAndConvertResult> {
        const { errors, filters: scannedFilters } = await RulesScanner.scanFilters(filters, scanOptions);
        const convertedRules = await RulesConverter.convert(scannedFilters, converterOptions);

        return { errors, scannedFilters, convertedRules };
    }
}
