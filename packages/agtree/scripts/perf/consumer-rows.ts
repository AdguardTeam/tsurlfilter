import type { ConsumerApi } from './consumer-api';
import type { ConsumerInputs } from './consumer-input';
import { type ConsumerLoop, ConsumerLoopFactory, type ConsumerPassFacts } from './consumer-loops';
import { type ConsumerRow, ConsumerScenario } from './consumer-scenarios';

/**
 * One available row that is ready to be timed.
 */
export interface PreparedConsumerRow {
    /**
     * Compiled loop.
     */
    loop: ConsumerLoop;

    /**
     * Input lines.
     */
    size: number;

    /**
     * Lines per timed chunk. A chunk never splits a list text.
     */
    chunkSize: number;

    /**
     * Unit, work, and counters of the row.
     */
    note: string;
}

/**
 * Prepares scenario rows in the same way for the Node command and for browsers.
 */
export class ConsumerRows {
    /**
     * Compiles one available row and proves that it reaches its target reads.
     *
     * @param row Scenario row.
     * @param api Loaded public namespaces.
     * @param prepared Prepared inputs.
     *
     * @returns Row that is ready to be timed.
     */
    public static prepare(row: ConsumerRow, api: ConsumerApi, prepared: ConsumerInputs): PreparedConsumerRow {
        const input = prepared.inputs[row.input];
        const loop = ConsumerLoopFactory.create(row.program, api, input);
        const facts = loop.inspect();
        if (facts.reads === 0) {
            throw new Error('the scenario reached none of its target reads');
        }
        return {
            loop,
            size: input.size,
            chunkSize: input.unit === 1 ? input.size : input.unit,
            note: ConsumerRows.describe(row, facts),
        };
    }

    /**
     * Explains why a row cannot run.
     *
     * @param missing Names of missing public APIs.
     *
     * @returns Report note.
     */
    public static unavailableNote(missing: readonly string[]): string {
        return `missing public API: ${missing.join(', ')}`;
    }

    /**
     * Describes the unit, the work, and the counters of a row.
     *
     * @param row Scenario row.
     * @param facts Counters of one pass.
     *
     * @returns Report note.
     */
    private static describe(row: ConsumerRow, facts: ConsumerPassFacts): string {
        const parts = [`per ${row.unit}`, row.description, `target reads: ${facts.reads}`];
        if (row.scenario === ConsumerScenario.Conversion) {
            parts.push(`converted: ${facts.converted}`);
        }
        if (facts.errors > 0) {
            parts.push(`reported invalid: ${facts.errors}`);
        }
        return parts.join('; ');
    }
}
