// leyyo-define:literal
const ITEMS = ['server', 'app'] as const;
/**
 * Where a service takes its resources from: `server` reads them from the text server, `app` owns
 * them and sends them to the server. Catalogs are read from the server in both.
 */
export type TextSourceMode = (typeof ITEMS)[number];
/** Every source mode. */
export const TextSourceModeItems: readonly [TextSourceMode, ...TextSourceMode[]] = ITEMS;
