export const APP_FLAVOR: 'dev' | 'beta' =
  typeof __APP_FLAVOR__ !== 'undefined' ? __APP_FLAVOR__ : 'dev';

export const IS_DEV_BUILD: boolean =
  typeof __IS_DEV_BUILD__ !== 'undefined' ? __IS_DEV_BUILD__ : true;

export const APP_VERSION: string =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.4.4';

export const APP_TITLE: string = IS_DEV_BUILD ? 'F1 Manager Dev' : 'F1 Manager Beta';

export const APP_VERSION_BADGE: string = `v${APP_VERSION} ${IS_DEV_BUILD ? 'Dev' : 'Beta'}`;
