import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DEMO } from "../content/demo";
import { axeViolations, renderApp } from "../test-utils";

afterEach(cleanup);

it("the demo needs no sign-in and no server; the doctor sees only what the patient allowed", async () => {
  for (const lang of ["bn", "en"] as const) {
    const transport = vi.fn(), w = DEMO[lang];
    const { container } = renderApp("/demo", { lang, transport });
    const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    expect((await screen.findByRole("note")).textContent).toContain(w.banner);
    press(w.doctor);
    expect(screen.getByText(w.closed)).toBeTruthy();
    expect(document.activeElement?.textContent).toBe(w.doctor); // the new step's heading
    press(w.toConsent);
    press(w.allow);
    press(w.summary);
    expect(screen.getByText(w.line1)).toBeTruthy();
    expect(screen.queryByText(w.line2)).toBeNull(); // the word nobody has checked is not in the summary
    press(w.check);
    press(w.fix);
    press(w.summary);
    expect(screen.getByText(w.line2)).toBeTruthy();
    expect(screen.getByRole("note").textContent).toContain(w.banner);
    expect(await axeViolations(container)).toEqual([]);
    expect(transport).not.toHaveBeenCalled();
    cleanup();
  }
});
