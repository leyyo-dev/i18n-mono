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
export { InvalidTextError } from './errors/invalid-text.error.ts';
export { LanguageNotEditableError } from './errors/language-not-editable.error.ts';
export { TextFileVersionError } from './errors/text-file-version.error.ts';
export { TextNotFoundError } from './errors/text-not-found.error.ts';
export { UnknownLanguageError } from './errors/unknown-language.error.ts';
export { TextCatalogTypeItems, type TextCatalogType } from './text-catalog-type.ts';
export { TextSourceModeItems, type TextSourceMode } from './text-source-mode.ts';
export { textCheck, type TextCheck } from './text-check.ts';
export {
  textCatalogFiles,
  type TextCatalogFile,
  type TextCatalogFiles,
  type TextCatalogMerge,
} from './text-catalog-files.ts';
export { textResolver, type TextResolver } from './text-resolver.ts';
export { textHttpAuth, type TextHttpAuth, type TextHttpHeaders } from './text-http-auth.ts';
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
  TextResource,
  TextResourceDoc,
  TextResourcePlain,
  TextResourcePut,
  TextResourcesChange,
  TextValue,
  TextVariations,
} from './types.ts';
