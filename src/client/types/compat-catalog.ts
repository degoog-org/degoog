import type { CompatCatalogItem } from "../../shared/engines/compat-layers";

export interface CompatCatalogGroup {
  key: string;
  label: string;
  items: CompatCatalogItem[];
}
