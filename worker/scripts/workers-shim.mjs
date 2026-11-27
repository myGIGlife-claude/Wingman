// Stand-in for `cloudflare:workers` in the Node build; scripts/cpu.mjs fills it in through globalThis.
export const env = (globalThis.__wingmanEnv ??= {});
