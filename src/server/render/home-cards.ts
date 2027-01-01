import {
  HOME_CARDS_ATTR,
  HOME_CARDS_MEMORY_KEY,
  HomeCardsState,
} from "../../shared/home-cards";
import { expectsHomeCards } from "../utils/extension-support/home-cards";

const HTML_OPEN = /<html\b/i;
const HOME_CONTAINER = /\bid\s*=\s*["']?main-home(?=["'\s>])/;

const _memoryScript = `<script>(function(){try{if(localStorage.getItem("${HOME_CARDS_MEMORY_KEY}")==="${HomeCardsState.None}")document.documentElement.removeAttribute("${HOME_CARDS_ATTR}")}catch(e){}})()</script>`;

const _mark = (html: string, state: string): string =>
  html.replace(HTML_OPEN, (open) => `${open} ${HOME_CARDS_ATTR}="${state}"`);

export const showHomeCards = (html: string): string =>
  _mark(html, HomeCardsState.Shown);

export const expectHomeCards = (html: string): string =>
  _mark(html, HomeCardsState.Expected).replace(
    /<head[^>]*>/i,
    (open) => `${open}\n  ${_memoryScript}`,
  );

export const markHomeCards = async (html: string): Promise<string> => {
  if (!HOME_CONTAINER.test(html) || !(await expectsHomeCards())) return html;
  return expectHomeCards(html);
};
