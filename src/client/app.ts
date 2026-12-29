import { init } from "./modules/init";
import "./utils/dom/md";
import "./utils/dom/drag-order";
import { exposeUiKit } from "./ui-kit";

exposeUiKit();

document.addEventListener("DOMContentLoaded", init);
