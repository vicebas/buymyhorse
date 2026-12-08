import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import SaveHorseButton from "@/components/horses/save-horse-button";

const push = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

describe("SaveHorseButton", () => {
  beforeEach(() => push.mockReset());

  it("sends signed-out users to login without calling the API", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    render(<SaveHorseButton horseId="horse-1" initialSaved={false} isLoggedIn={false} />);

    await userEvent.click(screen.getByRole("button", { name: "Favorite horse" }));

    expect(push).toHaveBeenCalledWith("/login");
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
