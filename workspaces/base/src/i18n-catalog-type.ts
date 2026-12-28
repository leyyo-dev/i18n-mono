// leyyo-define:literal
const ITEMS = ['enum', 'errors', 'entity', 'properties', 'actions', 'catalog'] as const;
/** What a catalog holds: an enum's values, a project's errors, an entity's parts, a project's texts. */
export type I18nCatalogType = (typeof ITEMS)[number];
/** Every catalog type. */
export const I18nCatalogTypeItems: readonly [I18nCatalogType, ...I18nCatalogType[]] = ITEMS;
