import './guard.ts';
import './literals.ts';

export {
  BundleChangeInput,
  BundlePath,
  CatalogPath,
  CatalogsChangeInput,
  EntityResourcesQuery,
  LanguageNamesQuery,
  NamesQuery,
  PickDocsInput,
  PickTextsInput,
  PutBundleInput,
  PutCatalogInput,
  PutResourceInput,
  ResourceDocsQuery,
  ResourcePath,
  ResourcesChangeInput,
  ResourceTextsQuery,
  TextBundleApi,
  TextCatalogApi,
  TextChangeApi,
  TextReadApi,
  TextResourceApi,
} from './api.ts';
export {
  InvalidTextError,
  LanguageNotEditableError,
  TextCycleError,
  TextNotFoundError,
  UnknownLanguageError,
} from './errors.ts';
export { TextCatalogTypeItems, type TextCatalogType } from './text-catalog-type.ts';
export { TextSourceModeItems, type TextSourceMode } from './text-source-mode.ts';
export { textCheck, type TextCheck } from './text-check.ts';
export { textResolver, type TextCatalogLoader, type TextResolver } from './text-resolver.ts';
export { textLanguages, type TextLanguagesTool, type TextSubject } from './text-languages.ts';
export {
  BUNDLE_EVENT,
  CATALOG_EVENT,
  RESOURCES_EVENT,
  textTopics,
  type TextTopics,
} from './text-topics.ts';
export type {
  TextBundle,
  TextBundleChange,
  TextCatalog,
  TextCatalogsChange,
  TextDoc,
  TextLanguageMap,
  TextLanguages,
  TextNotifier,
  TextPlain,
  TextRef,
  TextResource,
  TextResourceDoc,
  TextResourcePlain,
  TextResourcePut,
  TextResourcesChange,
  TextValue,
  TextVariation,
  TextVariations,
} from './types.ts';
