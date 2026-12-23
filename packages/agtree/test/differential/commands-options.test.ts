import { describe, expect, it } from 'vitest';

import { DifferentialCliError } from '../../scripts/differential/cli-status';
import {
    CandidateAdapterName,
    CommandSuite,
    DifferentialCommandOptions,
    OfflineReferenceName,
} from '../../scripts/differential/commands/options';
import { ListReference } from '../../scripts/differential/lists/types';
import { UboSuite } from '../../scripts/shared/providers';
import { OperationStatus } from '../../scripts/shared/status';

const failure = (call: () => unknown): unknown => {
    try {
        call();
    } catch (error) {
        return error;
    }
    throw new Error('Expected the command parser to reject the arguments');
};

describe('differential command option parsing', () => {
    it('uses full production defaults for the offline command', () => {
        expect(DifferentialCommandOptions.offline([])).toEqual({
            suites: [
                CommandSuite.Fixtures,
                CommandSuite.Mutants,
                CommandSuite.Padding,
                CommandSuite.Conversion,
            ],
            references: [OfflineReferenceName.V5, OfflineReferenceName.V4],
            adapters: [CandidateAdapterName.Ast, CandidateAdapterName.Validator],
            minimize: true,
        });
    });

    it('parses the conversion-stress suite explicitly', () => {
        expect(DifferentialCommandOptions.offline(['--suite', 'conversion'])).toMatchObject({
            suites: [CommandSuite.Conversion],
        });
        expect(() => DifferentialCommandOptions.offline(['--suite', 'conversion,fixtures'])).not.toThrow();
    });

    it('parses explicit smoke selections', () => {
        expect(DifferentialCommandOptions.offline([
            '--suite', 'fixtures',
            '--references', 'agtree-v5',
            '--adapters', 'ast',
            '--limit', '25',
            '--no-minimize',
        ])).toEqual({
            suites: [CommandSuite.Fixtures],
            references: [OfflineReferenceName.V5],
            adapters: [CandidateAdapterName.Ast],
            limit: 25,
            minimize: false,
        });
    });

    it('uses the small uBO suite offline by default and supports latest', () => {
        expect(DifferentialCommandOptions.ubo([])).toEqual({
            latest: false,
            suite: UboSuite.Small,
            adapters: [CandidateAdapterName.Ast, CandidateAdapterName.Validator],
            minimize: true,
        });
        expect(DifferentialCommandOptions.ubo([
            '--latest',
            '--suite', 'full',
            '--limit', '10',
            '--no-minimize',
        ])).toEqual({
            latest: true,
            suite: UboSuite.Full,
            adapters: [CandidateAdapterName.Ast, CandidateAdapterName.Validator],
            limit: 10,
            minimize: false,
        });
    });

    it('uses the full offline corpus suite and minimization for CoreLibs', () => {
        expect(DifferentialCommandOptions.corelibs([])).toEqual({
            suites: [CommandSuite.Fixtures, CommandSuite.Mutants, CommandSuite.Padding],
            adapters: [CandidateAdapterName.Ast, CandidateAdapterName.Validator],
            minimize: true,
            uboList: false,
        });
        expect(DifferentialCommandOptions.corelibs([
            '--suite', 'fixtures',
            '--adapters', 'ast',
            '--limit', '12',
            '--no-minimize',
            '--ubo-list',
        ])).toEqual({
            suites: [CommandSuite.Fixtures],
            adapters: [CandidateAdapterName.Ast],
            limit: 12,
            minimize: false,
            uboList: true,
        });
        expect(DifferentialCommandOptions.corelibs(['--minimize']).minimize).toBe(true);
    });

    it('uses every reference and all lists for the list command', () => {
        expect(DifferentialCommandOptions.lists([])).toEqual({
            references: [ListReference.V5, ListReference.V4, ListReference.Ubo, ListReference.CoreLibs],
            adapters: [CandidateAdapterName.Ast, CandidateAdapterName.Validator],
            minimize: true,
        });
        expect(DifferentialCommandOptions.lists([
            '--references', 'ubo,agtree-v5', '--lists', 'easylist,filter_2_', '--limit', '10', '--jobs', '2',
        ])).toMatchObject({
            references: [ListReference.Ubo, ListReference.V5],
            lists: ['easylist', 'filter_2_'],
            limit: 10,
            jobs: 2,
        });
        expect(() => DifferentialCommandOptions.lists(['--jobs', '0'])).toThrow(DifferentialCliError);
        expect(() => DifferentialCommandOptions.lists(['--lists', 'easylist,'])).toThrow(DifferentialCliError);
        expect(() => DifferentialCommandOptions.lists(['--suite', 'full'])).toThrow(DifferentialCliError);
    });

    it.each([
        ['--limit', '0'],
        ['--limit', '+1'],
        ['--limit', '-1'],
        ['--limit', '1e3'],
        ['--limit', '1000000'],
        ['--suite', '../fixtures'],
        ['--suite', 'fixtures/../../mutants'],
        ['--suite', 'fixtures\nmutants'],
        ['--suite', 'all,fixtures'],
        ['--suite', 'unknown'],
        ['--adapters', 'ast,../escape'],
        ['--references', 'agtree-v5/../../escape'],
        ['--input', '/etc/passwd'],
        ['--limit=10'],
        ['--limit', '10', '--limit', '20'],
        ['--limit', '100001'],
        ['--adapters', ''],
        ['--adapters', 'ast,'],
        ['--adapters', '--no-minimize'],
        ['fixtures'],
    ])('rejects unsafe or ambiguous arguments: %j', (...argv) => {
        const error = failure(() => DifferentialCommandOptions.offline(argv));

        expect(error).toBeInstanceOf(DifferentialCliError);
        expect((error as DifferentialCliError).status).toBe(OperationStatus.Failed);
    });

    it.each([
        ['--suite', 'fixtures'],
        ['--reference', 'agtree-v5'],
    ])('rejects unsupported uBO arguments: %j', (...argv) => {
        expect(() => DifferentialCommandOptions.ubo(argv)).toThrow(DifferentialCliError);
    });

    it('rejects a repeated uBO flag', () => {
        expect(() => DifferentialCommandOptions.ubo(['--latest', '--latest']))
            .toThrow("option '--latest' cannot be repeated");
    });

    it.each([
        ['--minimize', '--no-minimize'],
        ['--no-minimize', '--minimize'],
    ])('rejects opposite minimization flags: %j', (...argv) => {
        expect(() => DifferentialCommandOptions.offline(argv))
            .toThrow('Options --minimize and --no-minimize are mutually exclusive');
    });
});
