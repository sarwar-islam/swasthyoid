import { APPROVED_FIRST_AID } from "./content/reviewerPending";

// M10 Emergency Access is conditional (FRD M10: only with the clinical reviewer's and the lawyer's approval). Off unless the build
// sets VITE_FEATURE_EMERGENCY_ACCESS=1; when off, no emergency-profile, break-glass or review screen is reachable. Read on each
// use (a getter), so a test can switch it with vi.stubEnv.
export const flags = {
  firstAid: APPROVED_FIRST_AID.length > 0, // M7: no link to the cards until the clinical reviewer has approved one
  get emergencyAccess() {
    return import.meta.env.VITE_FEATURE_EMERGENCY_ACCESS === "1";
  },
  // audit L-01: the developer list of every portal (/portals) exists in development only, not on the public site
  get devPortals() {
    return import.meta.env.DEV;
  },
};
