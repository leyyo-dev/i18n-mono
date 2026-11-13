import { packageGuard } from '@leyyo/core';

// Imported first by the entry points, so a second copy fails before any of its code runs.
packageGuard.register('@leyyo/i18n-locale', import.meta.url);
