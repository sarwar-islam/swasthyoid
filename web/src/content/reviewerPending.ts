import type { ReviewedText } from "../api/types";

// The ONLY place the frontend holds clinical wording. (First-aid cards come from the server, approved in the console.) Every entry must be written or approved by the clinical reviewer (FRD
// invariant 2, M7: "first-aid cards are static and clinician-reviewed"; emergency messages are clinician-approved). The reviewer
// is not named yet (FRD question 7), so each entry is a REVIEWER-PENDING placeholder that says so on screen. Do not replace a
// placeholder with your own medical text: change `status` to "approved" only with the reviewer's signed wording.

const pending = (en: string, bn: string): ReviewedText =>
  ({ status: "REVIEWER-PENDING", en: `[REVIEWER-PENDING] ${en}`, bn: `[রিভিউয়ার-অনুমোদন বাকি] ${bn}` });

/** The emergency card's message, shown with the 999 call button. */
export const EMERGENCY_MESSAGE: ReviewedText = pending("Approved emergency message goes here.", "অনুমোদিত জরুরি বার্তা এখানে বসবে।");
