import { PERSONAL_BRAND } from "@karakeep/shared/brand";
// Working name for this personal edition. Naming never changes stored data.
export const BRAND = {
  ...PERSONAL_BRAND,
  scheme: "mykeep",
  defaultServer: "https://desktop-58521f8.taild32e7f.ts.net",
} as const;
