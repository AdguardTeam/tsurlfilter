import { expect } from 'vitest';

// High-resolution browser benchmarks require COOP and COEP response headers.
expect(globalThis.crossOriginIsolated).toBe(true);
