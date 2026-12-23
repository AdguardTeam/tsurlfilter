import { KnownIssue } from '../../known-issues';
import { type Case, defineCases } from '../_schema';

const cases = [{
    id: 'err-modifier-001',
    input: '||example.com^$',
    spec: ['MODG-08'],
    error: { code: 'MissingDelimiter', at: '$' },
    known: KnownIssue.V6Architecture,
}] satisfies Case[];

export default defineCases('errors/modifier', cases);
