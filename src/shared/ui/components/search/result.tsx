import { faviconHostname, linkHref, shortAddress } from "../../../utils/url";
import type { Child } from "../../tribute/types";

export interface ResultProps {
  title: Child;
  url: string;
  snippet?: Child;
  image?: string;
  favicon?: string;
  address?: Child;
  children?: Child;
}

const HIDE_BROKEN = "this.parentElement.style.display = 'none'";
const FAVICON_SIZE = 26;

export const Result = ({
  title,
  url,
  snippet,
  image,
  favicon,
  address,
  children,
}: ResultProps): JSX.Element => (
  <div class="result-item degoog-result">
    <div class="result-item-inner degoog-result--inner">
      {image ? (
        <div class="result-thumbnail-wrap degoog-result--thumb">
          <img
            class="result-thumbnail-img"
            src={image}
            alt=""
            loading="lazy"
            onerror={HIDE_BROKEN}
          />
        </div>
      ) : null}
      <div class="result-body degoog-result--body">
        <div class="result-url-row degoog-result--url-row">
          {favicon ? (
            <img
              class="result-favicon degoog-result--favicon"
              src={favicon}
              data-favicon-host={faviconHostname(url)}
              alt=""
              width={FAVICON_SIZE}
              height={FAVICON_SIZE}
              loading="lazy"
            />
          ) : null}
          <cite class="result-cite degoog-result--cite">
            {address ?? shortAddress(url)}
          </cite>
        </div>
        <a
          class="result-title degoog-result--title"
          href={linkHref(url)}
          target="_blank"
          rel="noopener noreferrer"
        >
          {title}
        </a>
        {snippet ? (
          <p class="result-snippet degoog-result--snippet">{snippet}</p>
        ) : null}
        <div class="result-engines degoog-result--engines">{children}</div>
      </div>
    </div>
  </div>
);
