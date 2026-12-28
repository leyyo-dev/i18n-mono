// The literals of the package get their FQNs here (the literal files hold only their lists):
// their texts are under these FQNs, and they are `literal` stereotypes.
import { defineLiteral } from '@leyyo/core';
import { TextCatalogTypeItems } from './text-catalog-type.ts';
import { TextSourceModeItems } from './text-source-mode.ts';
import { FQN } from './leyyo/namespace.ts';

defineLiteral(TextCatalogTypeItems, FQN.of('TextCatalogType'));
defineLiteral(TextSourceModeItems, FQN.of('TextSourceMode'));
