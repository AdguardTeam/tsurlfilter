import { AdGuardBaseProvider } from './adguard-base-provider';
import { AdGuardEnginePlatform, AdGuardEngineProvider } from './adguard-engine-provider';

/**
 * AdGuard providers registered for reproducible platform outputs.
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
     * @throws If the filter and platform pair is outside the verified matrix.
     */
    public static get(
        filterDirectory: string,
        platform: string,
    ): typeof AdGuardBaseProvider | typeof AdGuardEngineProvider {
        if (filterDirectory === 'filter_2_Base' && platform === AdGuardEnginePlatform.Windows) {
            return AdGuardBaseProvider;
        }
        if (AdGuardEngineProvider.findPair(filterDirectory, platform)) {
            return AdGuardEngineProvider;
        }
        throw new Error(`AdGuard provider is not registered: ${filterDirectory}/${platform}`);
    }
}
