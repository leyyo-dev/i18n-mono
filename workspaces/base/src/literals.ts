// The literals of the package get their FQNs here (the literal files hold only their lists):
// their texts are under these FQNs, and they are `literal` stereotypes.
import { defineLiteral } from '@leyyo/core';
import { I18nCatalogTypeItems } from './i18n-catalog-type.ts';
import { I18nSourceModeItems } from './i18n-source-mode.ts';
import { FQN } from './leyyo/namespace.ts';

defineLiteral(I18nCatalogTypeItems, FQN.of('I18nCatalogType'));
defineLiteral(I18nSourceModeItems, FQN.of('I18nSourceMode'));
