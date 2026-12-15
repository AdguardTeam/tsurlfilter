import { type CorpusLock } from '../lock';

import { AdGuardBaseProvider } from './adguard-base-provider';

/**
 * Registered provider and the filter and platform pair it owns.
 */
interface AdGuardProviderEntry {
    /**
     * FiltersRegistry filter directory.
     */
    filterDirectory: string;

    /**
     * Platform family name.
     */
    platform: string;

    /**
     * Provider implementation.
     */
    provider: typeof AdGuardBaseProvider;
}

/**
 * AdGuard providers registered for the verified corpus slice.
 */
export class AdGuardProviderRegistry {
    /**
     * Providers available to corpus acquisition and verification.
     */
    private static readonly entries: AdGuardProviderEntry[] = [
        {
            filterDirectory: 'filter_2_Base',
            platform: 'windows',
            provider: AdGuardBaseProvider,
        },
    ];

    /**
     * Returns a registered provider or rejects an unregistered combination.
     *
     * @param filterDirectory FiltersRegistry directory.
     * @param platform Platform family.
     *
     * @returns Provider implementation.
     *
     * @throws If the filter and platform pair is outside this slice.
     */
    public static get(filterDirectory: string, platform: string): typeof AdGuardBaseProvider {
        const entry = AdGuardProviderRegistry.entries.find((candidate) => (
            candidate.filterDirectory === filterDirectory && candidate.platform === platform
        ));
        if (!entry) {
            throw new Error(`AdGuard provider is not registered: ${filterDirectory}/${platform}`);
        }
        return entry.provider;
    }

    /**
     * Selects the registered provider whose locked inputs a corpus lock holds.
     *
     * @param lock Corpus lock.
     *
     * @returns Provider implementation for the lock.
     *
     * @throws If the lock matches no registered provider or more than one.
     */
    public static forLock(lock: CorpusLock): typeof AdGuardBaseProvider {
        const matches = AdGuardProviderRegistry.entries.filter(({ provider }) => (
            Boolean(lock.providers[provider.providerKey])
            && provider.lockRequests.every((request) => (
                lock.repositories[request.repository]?.files.some((file) => file.path === request.path) ?? false
            ))
        ));
        if (matches.length !== 1) {
            throw new Error(`Corpus lock matches ${matches.length} registered AdGuard providers, expected one`);
        }
        return matches[0].provider;
    }
}
