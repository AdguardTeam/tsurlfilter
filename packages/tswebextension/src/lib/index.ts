// This file is needed only for testing purposes.
// Export content-script classes directly: the entry point starts controllers
// on import, which must not happen in unrelated background tests.
export * from './common';
export * from './mv2/background';
export { CookieController } from './common/content-script/cookie-controller';
export { CssHitsCounter } from './common/content-script/css-hits-counter';
