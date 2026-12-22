/**
 * Greedy shrink result.
 */
export interface ShrinkResult {
    /**
     * Shrunk text.
     */
    text: string;

    /**
     * Number of oracle calls.
     */
    evaluations: number;
}

/**
 * Greedy character shrinker for deterministic fuzz signatures.
 */
export class GreedyShrinker {
    /**
     * Removes chunks and simplifies letters while one signature remains.
     *
     * @param input Failing input.
     * @param fails Whether a candidate reproduces the same signature.
     * @param maxEvaluations Maximum oracle calls.
     *
     * @returns Shrunk text and evaluation count.
     */
    public static shrink(
        input: string,
        fails: (candidate: string) => boolean,
        maxEvaluations = 2000,
    ): ShrinkResult {
        let current = input;
        let evaluations = 0;
        const tryCandidate = (candidate: string): boolean => {
            if (candidate === current || evaluations >= maxEvaluations) {
                return false;
            }
            evaluations += 1;
            return fails(candidate);
        };
        let progress = true;
        while (progress && evaluations < maxEvaluations) {
            progress = false;
            for (let chunk = Math.max(1, current.length >> 1); chunk >= 1; chunk = chunk === 1 ? 0 : chunk >> 1) {
                for (let index = 0; index < current.length;) {
                    const candidate = current.slice(0, index) + current.slice(index + chunk);
                    if (tryCandidate(candidate)) {
                        current = candidate;
                        progress = true;
                    } else {
                        index += chunk;
                    }
                }
            }
        }
        for (let index = 0; index < current.length && evaluations < maxEvaluations; index += 1) {
            if (/[b-zA-Z0-9]/.test(current[index])) {
                const candidate = `${current.slice(0, index)}a${current.slice(index + 1)}`;
                if (tryCandidate(candidate)) {
                    current = candidate;
                }
            }
        }
        return { text: current, evaluations };
    }
}
