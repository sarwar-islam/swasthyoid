// Who runs this site and how to reach them. Nothing here is made up: each value comes from the build's settings, and while one is empty the
// public site leaves its place out; the development site says which setting is missing (docs/DEPLOYMENT.md, "Who runs the site").
const value = (text: string | undefined) => text?.trim() || null;

export const site = {
  /** The person or organisation answerable for the site. */
  get operator() { return value(import.meta.env.VITE_SITE_OPERATOR); },
  get email() { return value(import.meta.env.VITE_SITE_EMAIL); },
  /** "Name, role; Name, role" */
  get team() { return (value(import.meta.env.VITE_SITE_TEAM) ?? "").split(";").map((person) => person.trim()).filter(Boolean); },
};
/** What to say where a value is missing: its setting's name in development, nothing on the public site. */
export const missing = (setting: string) => (import.meta.env.DEV ? `[${setting}]` : null);
