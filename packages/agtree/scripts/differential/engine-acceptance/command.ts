import { EngineAcceptanceComparison } from './compare';
import { EngineAcceptanceReportFactory } from './report';
import type {
    AgTreeAcceptanceAdapter,
    EngineAcceptanceAdapter,
    EngineAcceptanceCase,
    EngineAcceptanceMetadata,
    EngineAcceptanceRunResult,
} from './types';

/**
 * Injected report-only command core.
 */
export class EngineAcceptanceCommand {
    /**
     * Runs a comparison and always returns success for valid infrastructure.
     *
     * @param options Generated inputs, adapters, and reproduction metadata.
     * @param options.cases Generated inputs.
     * @param options.agTree Current AGTree adapter.
     * @param options.engine Released-engine adapter.
     * @param options.metadata Reproduction metadata.
     *
     * @returns Report and zero exit code, including when drift rows exist.
     */
    public static run(options: {
        cases: readonly EngineAcceptanceCase[];
        agTree: AgTreeAcceptanceAdapter;
        engine: EngineAcceptanceAdapter;
        metadata: EngineAcceptanceMetadata;
    }): EngineAcceptanceRunResult {
        const rows = EngineAcceptanceComparison.compare(options.cases, options.agTree, options.engine);
        return {
            exitCode: 0,
            report: EngineAcceptanceReportFactory.create({
                cases: options.cases,
                rows,
                metadata: options.metadata,
            }),
        };
    }
}
