export const NoscriptRedirect = ({ url }: { url: string }): JSX.Element => (
  <noscript>
    <meta http-equiv="refresh" content={`0;url=${url}`} />
  </noscript>
);
