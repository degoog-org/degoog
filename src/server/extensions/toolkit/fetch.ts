import type { TransportFetchOptions } from "../../types/extension";
import { outgoingFetch } from "../../utils/net/outgoing";
import { getTransport } from "../transports/registry";
import { requestError, withoutAddresses } from "./errors";
import type { ToolkitFetch } from "./types";

const NO_PROXY = { pinnedProxy: null };
const BODY_READERS = ["arrayBuffer", "blob", "bytes", "formData", "json", "text"] as const;

const _request = async <T>(work: Promise<T>, explain: (err: unknown) => unknown): Promise<T> => {
  try {
    return await work;
  } catch (err) {
    throw explain(err);
  }
};

export const toolkitFetch: ToolkitFetch = async (url, { proxy = true, transport, ...init } = {}) => {
  if (transport && !getTransport(transport)) throw new Error(`there is no transport called ${transport}`);
  const explain = transport ? withoutAddresses : requestError;
  const response = await _request(
    outgoingFetch(url, init as TransportFetchOptions, transport, proxy ? undefined : NO_PROXY),
    explain,
  );
  for (const name of BODY_READERS) {
    const read = response[name].bind(response) as () => Promise<never>;
    response[name] = () => _request(read(), explain);
  }
  return response;
};
