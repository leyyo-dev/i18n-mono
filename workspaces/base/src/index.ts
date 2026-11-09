import './guard.ts';
import './literals.ts';

export {
  BundlePath,
  BundleTextsPath,
  CatalogPath,
  CatalogTextsPath,
  EntityResourcesQuery,
  PickResourcesInput,
  PutBundleInput,
  PutCatalogInput,
  PutResourceInput,
  ResourcePath,
  ResourceTextsPath,
  ResourceTextsQuery,
  TextBundleApi,
  TextCatalogApi,
  TextReadApi,
  TextResourceApi,
} from './api.ts';
export { InvalidTextError, TextCycleError, TextNotFoundError } from './errors.ts';
export { TextCatalogTypeItems, type TextCatalogType } from './text-catalog-type.ts';
export { textCheck, type TextCheck } from './text-check.ts';
export { textResolver, type TextCatalogLoader, type TextResolver } from './text-resolver.ts';
export type {
  LanguageCode,
  ResolvedBundle,
  ResolvedResource,
  ResolvedTexts,
  TextBundle,
  TextCatalog,
  TextCriteria,
  TextRef,
  TextResource,
  TextValue,
  TextVariation,
} from './types.ts';
