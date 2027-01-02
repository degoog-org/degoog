export type BoolSetting = boolean | string;

export type ServerSettingsData = {
  proxyEnabled?: BoolSetting;
  proxyStoreEnabled?: BoolSetting;
  proxyUrls?: string;
  proxyCooldownMinutes?: string;
  proxyCooldownTriggers?: string;
  proxyHostGroups?: string;
  imageProxyAllowLocal?: BoolSetting;
  imageProxyAllowList?: string;
  imageProxyJpegXl?: BoolSetting;
  blockClientLeaks?: BoolSetting;
  privacyPolicy?: string;
  rateLimitEnabled?: BoolSetting;
  rateLimitBurstWindow?: string;
  rateLimitBurstMax?: string;
  rateLimitLongWindow?: string;
  rateLimitLongMax?: string;
  rateLimitSuggestEnabled?: BoolSetting;
  rateLimitSuggestBurstWindow?: string;
  rateLimitSuggestBurstMax?: string;
  rateLimitSuggestLongWindow?: string;
  rateLimitSuggestLongMax?: string;
  requestBodyMaxKb?: string;
  acDebounceMs?: string;
  languagesEnabled?: BoolSetting;
  languages?: string;
  streamingEnabled?: BoolSetting;
  infiniteScrollEnabled?: BoolSetting;
  streamingAutoRetry?: BoolSetting;
  streamingMaxRetries?: string;
  streamingPanelsMaxWaitMs?: string;
  resultCompression?: string;
  streamingDisabledTypes?: string;
  domainBlockEnabled?: BoolSetting;
  domainBlockList?: string;
  domainBlockUiEnabled?: BoolSetting;
  domainReplaceEnabled?: BoolSetting;
  domainReplaceList?: string;
  domainReplaceUiEnabled?: BoolSetting;
  domainScoreEnabled?: BoolSetting;
  domainScoreList?: string;
  domainScoreUiEnabled?: BoolSetting;
  customCss?: string;
  apiKeySearchEnabled?: BoolSetting;
  apiKeySuggestEnabled?: BoolSetting;
  apiPlaygroundEnabled?: BoolSetting;
  honeypotEnabled?: BoolSetting;
  logosEnabled?: BoolSetting;
  honeypotCssCheck?: BoolSetting;
  honeypotBanDuration?: string;
  nojsEnabled?: BoolSetting;
  nojsCssCheck?: BoolSetting;
  degoogIndexerEnabled?: BoolSetting;
  searxCompatEnabled?: BoolSetting;
  searxApiEnabled?: BoolSetting;
  fourgetCompatEnabled?: BoolSetting;
  engineOriginDisplay?: string;
  instanceLanguage?: string;
};

export type ButtonStateHandler = (
  id: string,
  action: () => Promise<void>,
  successKey: string,
  failKey?: string,
) => void;
