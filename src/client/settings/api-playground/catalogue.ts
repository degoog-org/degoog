import { API_PLAYGROUND_ROUTE, type ApiCatalogue } from "../../../shared/api-doc";
import { getBase } from "../../utils/net/base-url";
import { authHeaders } from "../../utils/net/request";

export type CatalogueResult = { catalogue: ApiCatalogue } | { error: "disabled" | "failed" };

const NOT_FOUND = 404;

export const fetchCatalogue = async (getToken: () => string | null): Promise<CatalogueResult> => {
  try {
    const res = await fetch(`${getBase()}${API_PLAYGROUND_ROUTE}`, { headers: authHeaders(getToken) });
    if (res.status === NOT_FOUND) return { error: "disabled" };
    if (!res.ok) return { error: "failed" };
    return { catalogue: (await res.json()) as ApiCatalogue };
  } catch (err) {
    console.warn("[api-playground] catalogue load failed", err);
    return { error: "failed" };
  }
};

export const fetchApiKey = async (getToken: () => string | null): Promise<string | null> => {
  try {
    const res = await fetch(`${getBase()}/api/settings/api-key`, { headers: authHeaders(getToken) });
    if (!res.ok) return null;
    const data = (await res.json()) as { key?: string };
    return data.key || null;
  } catch (err) {
    console.warn("[api-playground] api key load failed", err);
    return null;
  }
};
