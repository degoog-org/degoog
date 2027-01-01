import type { TransportFetchOptions } from "../../types/extension";
import { outgoingFetch } from "../../utils/net/outgoing";
import { getTransport } from "../transports/registry";
import { requestError } from "./errors";
import type { ToolkitFetch } from "./types";

const NO_PROXY = { pinnedProxy: null };
const BODY_READERS = [
  "arrayBuffer",
  "blob",
  "bytes",
  "formData",
  "json",
  "text",
] as const;

const _request = async <T>(work: Promise<T>): Promise<T> => {
  try {
    return await work;
  } catch (err) {
    throw requestError(err);
  }
};

export const toolkitFetch: ToolkitFetch = async (
  url,
  { proxy = true, transport, ...init } = {},
) => {
  if (transport && !getTransport(transport))
    throw new Error(`there is no transport called ${transport}`);
  const response = await _request(
    outgoingFetch(
      url,
      init as TransportFetchOptions,
      transport,
      proxy ? undefined : NO_PROXY,
    ),
  );
  for (const name of BODY_READERS) {
    const read = response[name].bind(response) as () => Promise<never>;
    response[name] = () => _request(read());
  }
  return response;
};
