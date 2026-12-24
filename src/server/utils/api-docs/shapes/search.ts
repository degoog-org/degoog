import { ImgColor, ImgLayout, ImgNsfw, ImgSize, ImgType, TIME_FILTERS } from "../../../types/search";
import { REGION_PARAM } from "../../../../shared/region";
import { SEARX_FORMAT_PARAM } from "../../../extensions/compatibility-layer/searx/api-shape";
import { SAFE_MODE_PARAM } from "../../../../shared/image-filter";
import { EVENT_STREAM_MIME, JSON_MIME } from "../../../../shared/streams/event-stream";
import { ENGINE_BANGS_FIELD } from "../../../../shared/settings/sync";
import { anything, decimal, flag, integer, list, oneOf, shape, text } from "../schema";

const LOCALE_FIELDS = {
  lang: text("lang", { example: "en" }),
  [REGION_PARAM]: text("region", { example: "us" }),
};

const TIME_FIELDS = {
  time: oneOf("time", TIME_FILTERS, { default: "any" }),
  dateFrom: text("date-from", { format: "date" }),
  dateTo: text("date-to", { format: "date" }),
};

const IMAGE_FILTER_FIELDS = {
  imgColor: oneOf("img-color", Object.values(ImgColor)),
  imgSize: oneOf("img-size", Object.values(ImgSize)),
  imgType: oneOf("img-type", Object.values(ImgType)),
  imgLayout: oneOf("img-layout", Object.values(ImgLayout)),
  [SAFE_MODE_PARAM]: oneOf("safe-mode", Object.values(ImgNsfw)),
};

const FILTER_FIELDS = { ...LOCALE_FIELDS, ...TIME_FIELDS, ...IMAGE_FILTER_FIELDS };

const PAGED_FIELDS = {
  type: text("search-type", { default: "web", example: "web" }),
  page: integer("page", { minimum: 1, default: 1 }),
};

const QUERY_PARAM = text("q", { example: "degoog" });

const FORMAT_FIELD = { [SEARX_FORMAT_PARAM]: oneOf("searx-format", ["json"]) };

const ENGINE_TOGGLES = { additionalProperties: flag("engine-toggle") };

const BODY_IMAGE_FIELDS = {
  image: text("image"),
  imageQuery: text("image-query"),
};

const ENGINE_LIST = list(text(), "engines", { example: [] });

export const SEARCH_QUERY = shape(
  { q: QUERY_PARAM, ...PAGED_FIELDS, ...FILTER_FIELDS, ...FORMAT_FIELD },
  ["q"],
  ENGINE_TOGGLES,
);

export const SEARCH_BODY = shape(
  { query: QUERY_PARAM, engines: ENGINE_LIST, ...PAGED_FIELDS, ...FILTER_FIELDS, ...FORMAT_FIELD, ...BODY_IMAGE_FIELDS },
  ["query"],
);

const ENGINE_NAME = text("engine-name", { example: "duckduckgo-engine" });

export const RETRY_QUERY = shape(
  { q: QUERY_PARAM, engine: ENGINE_NAME, ...PAGED_FIELDS, ...FILTER_FIELDS, ...FORMAT_FIELD },
  ["q", "engine"],
  ENGINE_TOGGLES,
);

export const RETRY_BODY = shape(
  { query: QUERY_PARAM, engine: ENGINE_NAME, engines: ENGINE_LIST, ...PAGED_FIELDS, ...FILTER_FIELDS, ...FORMAT_FIELD, ...BODY_IMAGE_FIELDS },
  ["query", "engine"],
);

const TAB_FIELD = text("tab-id");

export const TAB_SEARCH_QUERY = shape(
  { tab: TAB_FIELD, q: QUERY_PARAM, page: PAGED_FIELDS.page, ...FILTER_FIELDS },
  ["tab", "q"],
  ENGINE_TOGGLES,
);

export const TAB_SEARCH_BODY = shape(
  { tab: TAB_FIELD, query: QUERY_PARAM, engines: ENGINE_LIST, page: PAGED_FIELDS.page, ...FILTER_FIELDS },
  ["tab", "query"],
);

export const LUCKY_QUERY = shape({ q: QUERY_PARAM, ...FILTER_FIELDS }, ["q"], ENGINE_TOGGLES);

const RESULT = shape({
  title: text(),
  url: text(),
  snippet: text(),
  source: text(),
  thumbnail: text(),
  score: decimal(),
  sources: list(text()),
  favicon: text(),
  junk: flag("junk"),
});

const ENGINE_TIMING = shape({
  name: text(),
  id: text(),
  time: integer(),
  resultCount: integer(),
  status: text(),
  errorReason: text(),
});

export const RESULTS = list(RESULT);

export const ENGINE_TIMINGS = list(ENGINE_TIMING);

export const SEARCH_RESPONSE = shape({
  results: RESULTS,
  query: text(),
  totalTime: integer(),
  type: text(),
  engineTimings: ENGINE_TIMINGS,
  relatedSearches: list(text()),
  totalPages: integer(),
});

export const SUGGEST_QUERY = shape({ q: QUERY_PARAM }, ["q"]);

export const SUGGEST_BODY = shape({ query: QUERY_PARAM }, ["query"]);

export const SUGGESTIONS = list(shape({ text: text(), source: text() }));

export const OPENSEARCH_SUGGESTIONS = list({ oneOf: [text(), list(text())] });

export const SLOTS_HEADERS = shape({
  Accept: oneOf("slots-accept", [JSON_MIME, EVENT_STREAM_MIME], { default: JSON_MIME }),
});

const SEALED_RESULTS = list(anything(), "sealed-results");

export const SLOTS_BODY = shape({
  query: QUERY_PARAM,
  type: PAGED_FIELDS.type,
  results: SEALED_RESULTS,
});

export const GLANCE_BODY = shape(
  { query: QUERY_PARAM, type: PAGED_FIELDS.type, results: SEALED_RESULTS },
  ["query"],
);

export const SLOT_PANELS = shape({ panels: list(anything()), pending: flag() });

const BANGS_PARAM = { [ENGINE_BANGS_FIELD]: text("bangs", { example: "" }) };

export const COMMANDS_QUERY = shape(BANGS_PARAM);

export const COMMAND_QUERY = shape(
  { q: text("command", { example: "!help" }), ...PAGED_FIELDS, ...FILTER_FIELDS, ...BANGS_PARAM },
  ["q"],
  ENGINE_TOGGLES,
);

export const COMMAND_BODY = shape(
  {
    query: text("command", { example: "!help" }),
    engines: ENGINE_LIST,
    ...PAGED_FIELDS,
    ...FILTER_FIELDS,
    [ENGINE_BANGS_FIELD]: list(text(), "bangs"),
  },
  ["query"],
);

export const COMMAND_RESPONSE = shape({
  type: text(),
  trigger: text(),
  title: text(),
  html: text(),
  results: RESULTS,
  page: integer(),
  totalPages: integer(),
  searchType: text(),
});
