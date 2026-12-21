/**
 * @file Compatibility tables types (hybrid trie structure).
 */

import type { TrieNode } from './trie';

/**
 * Hybrid compatibility table row.
 * Uses both a trie for wildcard queries and a flat map for O(1) specific lookups.
 *
 * @template T Type of the compatibility data.
 */
export interface HybridCompatibilityTableRow<T> {
    /**
     * Trie for hierarchical wildcard queries.
     * Keyed by path segments: product → type → specific.
     */
    trie: TrieNode<T>;

    /**
     * Flat map for O(1) specific platform lookups.
     * Keyed by platform string (e.g., 'adg_os_windows').
     */
    flatMap: Map<string, T>;

    /**
     * Shared storage for data deduplication.
     * Array of unique data entries referenced by trie and flatMap.
     */
    shared: T[];
}

/**
 * Compatibility table.
 * Maps feature names to their hybrid compatibility rows.
 * A name or alias may belong to more than one row when products use the same
 * name for different features.
 *
 * @template T Type of the compatibility data.
 */
export interface CompatibilityTable<T> {
    /**
     * Map of feature names to their compatibility data.
     * A name can be declared by more than one feature row when different
     * products use the same name or alias for different features.
     */
    rows: Map<string, HybridCompatibilityTableRow<T>[]>;
}
