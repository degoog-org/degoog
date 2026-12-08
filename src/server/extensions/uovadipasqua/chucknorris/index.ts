import type { Uovadipasqua } from "../../../types/extension";
import { outgoingFetch } from "../../../utils/net/outgoing";

const CHUCK_API = "https://api.chucknorris.io/jokes/random";

export const uovadipasqua: Uovadipasqua = {
  id: "chucknorris",
  repeatOnQuery: true,
  clientStorage: {
    localStorageKey: "degoog:uovadipasqua:chucknorris",
  },
  triggers: [
    { type: "search-query", pattern: "chuck norris" },
    { type: "search-query", pattern: "chuck norris off" },
  ],
  routes: [
    {
      method: "get",
      path: "/joke",
      doc: {
        summary: "api-playground.eggs.chucknorris-joke",
        response: "json",
        responseSchema: { type: "object", properties: { value: { type: "string", nullable: true } } },
      },
      handler: async () => {
        const res = await outgoingFetch(CHUCK_API);
        if (!res.ok) return new Response(null, { status: 502 });
        const data = await res.json() as { value?: string };
        return Response.json({ value: data.value ?? null });
      },
    },
  ],
};
