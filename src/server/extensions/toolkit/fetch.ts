import type { TransportFetchOptions } from "../../types/extension";
import { outgoingFetch } from "../../utils/net/outgoing";
import { requestError } from "./errors";
import type { ToolkitFetch } from "./types";

const TRANSPORT = "fetch";
const NO_PROXY = { pinnedProxy: null };
const BODY_READERS = ["arrayBuffer", "blob", "bytes", "formData", "json", "text"] as const;

const _request = async <T>(work: Promise<T>): Promise<T> => {
  try {
    return await work;
  } catch (err) {
    throw requestError(err);
  }
};

export const toolkitFetch: ToolkitFetch = async (url, { proxy = true, ...init } = {}) => {
  const response = await _request(
    outgoingFetch(url, init as TransportFetchOptions, TRANSPORT, proxy ? undefined : NO_PROXY),
  );
  for (const name of BODY_READERS) {
    const read = response[name].bind(response) as () => Promise<never>;
    response[name] = () => _request(read());
  }
  return response;
};
