/**
 * Replaces the sandbox runner only for the uBO CLI process tests.
 *
 * @param {string} specifier Module specifier.
 * @param {object} context Resolution context.
 * @param {string} [context.parentURL] Parent module URL.
 * @param {Function} nextResolve Next loader hook.
 *
 * @returns {Promise<object>} Module resolution.
 */
export async function resolve(specifier, context, nextResolve) {
    if (specifier === './ubo-sandbox.ts' && context.parentURL?.endsWith('/scripts/shared/ubo-cli.ts')) {
        return {
            url: new URL('./ubo-probe-stub.mjs', import.meta.url).href,
            shortCircuit: true,
        };
    }
    return nextResolve(specifier, context);
}
