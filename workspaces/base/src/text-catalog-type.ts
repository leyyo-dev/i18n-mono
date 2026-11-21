// leyyo-define:literal
const ITEMS = ['enum', 'errors', 'entity', 'properties', 'actions', 'catalog'] as const;
/** What a catalog holds: an enum's values, a project's errors, an entity's parts, a project's texts. */
export type TextCatalogType = (typeof ITEMS)[number];
/** Every catalog type. */
export const TextCatalogTypeItems: readonly [TextCatalogType, ...TextCatalogType[]] = ITEMS;
