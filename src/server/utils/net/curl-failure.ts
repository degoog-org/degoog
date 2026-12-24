import { OutgoingError } from "./outgoing-error";
import { ProxyConnectError } from "./proxy-error";
import { TimeoutError } from "./timeout-error";

const PROXY_EXIT_CODES = new Set([5, 7, 97]);
const TIMEOUT_EXIT_CODE = 28;

export const curlFailure = (exitCode: number, message: string, proxied: boolean): Error => {
  if (proxied && PROXY_EXIT_CODES.has(exitCode)) return new ProxyConnectError(message);
  return exitCode === TIMEOUT_EXIT_CODE ? new TimeoutError(message) : new OutgoingError(message);
};
