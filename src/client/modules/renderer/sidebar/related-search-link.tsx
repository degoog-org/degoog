export const RelatedSearchLink = ({ term }: { term: string }): JSX.Element => (
  <a class="related-search-link degoog-link" data-query={term} role="link" tabindex="0" data-press>
    {term}
  </a>
);
