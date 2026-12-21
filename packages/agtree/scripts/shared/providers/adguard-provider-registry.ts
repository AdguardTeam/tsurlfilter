import { AdGuardBaseProvider } from './adguard-base-provider';
import { AdGuardEnginePlatform, AdGuardEngineProvider } from './adguard-engine-provider';

/**
 * Registered AdGuard provider implementation.
 */
type AdGuardProvider = typeof AdGuardBaseProvider | typeof AdGuardEngineProvider;

/**
 * AdGuard providers registered for the verified corpus slice.
 */
export class AdGuardProviderRegistry {
    /**
     * Returns a registered provider or rejects an unregistered combination.
     *
     * @param filterDirectory FiltersRegistry filter directory.
     * @param platform Platform family name.
     *
     * @returns Provider implementation.
     *
     * @throws If the filter and platform pair is outside the verified matrix.
     */
    public static get(filterDirectory: string, platform: string): AdGuardProvider {
        if (filterDirectory === 'filter_2_Base' && platform === AdGuardEnginePlatform.Windows) {
            return AdGuardBaseProvider;
        }
        if (AdGuardEngineProvider.findPair(filterDirectory, platform)) {
            return AdGuardEngineProvider;
        }
        throw new Error(`AdGuard provider is not registered: ${filterDirectory}/${platform}`);
    }
}
