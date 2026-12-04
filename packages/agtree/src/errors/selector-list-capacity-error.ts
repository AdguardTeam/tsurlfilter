/**
 * @file Error thrown when a selector list exceeds its fixed storage capacity.
 */

import { AdblockSyntaxError } from './adblock-syntax-error';

/**
 * Syntax error used to distinguish selector-list capacity overflows from
 * other syntax errors without inspecting the error message.
 */
export class SelectorListCapacityError extends AdblockSyntaxError {}
