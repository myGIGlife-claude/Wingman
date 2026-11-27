// The backend Torn client, with two error-code fixes from the audit: 18 (key paused by its owner) is a key problem,
// 24 (Torn temporarily unavailable) is transient. Backend files that import ./torn.ts get this module (see build.mjs).
import { TornError } from '../../backend/src/torn.ts';
export * from '../../backend/src/torn.ts';

export const isKeyProblem = (e: unknown) => e instanceof TornError && [2, 10, 13, 18].includes(e.code);
export const isTransient = (e: unknown) => !(e instanceof TornError) || [5, 8, 9, 14, 17, 24].includes(e.code);
