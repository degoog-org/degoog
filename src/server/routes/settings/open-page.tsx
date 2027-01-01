import { renderHtml } from "../../../shared/ui/tribute/html";

const OpenPage = ({ address }: { address: string }): JSX.Element => (
  <html>
    <head>
      <title>degoog</title>
      <meta name="color-scheme" content="light dark" />
      <meta name="referrer" content="no-referrer" />
      <meta http-equiv="refresh" content={`0;url=${address}`} />
    </head>
  </html>
);

export const openPage = (address: string): Response =>
  new Response(`<!DOCTYPE html>${renderHtml(<OpenPage address={address} />)}`, {
    headers: {
      "Content-Type": "text/html; charset=UTF-8",
      "Cache-Control": "no-store",
    },
  });
