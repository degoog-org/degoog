import { anything, flag, shape, text } from "../schema";

export const OK_RESPONSE = shape({ ok: flag() });

export const ERROR_RESPONSE = shape({ error: text() });

export const KEY_VALUE_RESPONSE = anything();
