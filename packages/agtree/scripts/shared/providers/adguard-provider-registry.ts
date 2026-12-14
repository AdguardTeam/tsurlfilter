import { AdGuardBaseProvider } from './adguard-base-provider';

/**
 * Providers registered in the current acquisition slice.
 */
export class AdGuardProviderRegistry {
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
        if (filterDirectory !== 'filter_2_Base' || platform !== 'windows') {
            throw new Error(`AdGuard provider is not registered: ${filterDirectory}/${platform}`);
        }
        return AdGuardBaseProvider;
    }
}
