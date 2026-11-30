import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import type { Session } from "@reel/edl";
import { useEditor } from "../../store";
import { CreateTab } from "./CreateTab";

afterEach(() => {
  cleanup();
  useEditor.setState({ slug: null, session: null, sessionBusy: false, view: "home" });
});

function sessionWith(pending: boolean, lines: string[]): Session {
  return {
    version: 1,
    turns: [
      { role: "user", at: "t", text: "make it dreamy", attachments: [] },
      {
        role: "assistant",
        at: new Date().toISOString(),
        agent: "generation",
        pending,
        items: lines.map((label) => ({ type: "status", icon: "thinking", label })),
      },
    ],
  };
}

describe("CreateTab chain of thought", () => {
  it("shows each step while a run is in progress and keeps growing", () => {
    useEditor.setState({
      slug: "demo",
      view: "editor",
      session: sessionWith(true, ["Assembling baseline"]),
      sessionBusy: true,
    });
    render(<CreateTab />);

    expect(screen.getByText("Assembling baseline")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Thinking/ })).toHaveAttribute("aria-expanded", "true");

    act(() => {
      useEditor.setState({
        session: sessionWith(true, ["Assembling baseline", "Opening on the widest shot."]),
      });
    });
    expect(screen.getByText("Opening on the widest shot.")).toBeInTheDocument();
  });

  it("collapses the chain once the run finishes", () => {
    useEditor.setState({
      slug: "demo",
      view: "editor",
      session: sessionWith(false, ["Assembling baseline", "Opening on the widest shot."]),
      sessionBusy: false,
    });
    render(<CreateTab />);

    expect(screen.getByRole("button", { name: "Thought through 2 steps" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.queryByText("Assembling baseline")).not.toBeInTheDocument();
  });
});
