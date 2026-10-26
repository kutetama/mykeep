import { router } from "expo-router";

// dismissTo removes intermediate screens and also handles a direct/shared entry
// where the library is not yet present in the navigation history.
export function returnToLocalLibrary() {
  router.dismissTo("/local");
}
