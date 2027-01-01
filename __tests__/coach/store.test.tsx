import React from "react";
import { act, fireEvent, render } from "@testing-library/react-native";
import { createWorkspace } from "@/features/coach/workspace";
import { CoachSwitch } from "@/features/coach/ModeSwitch";
import { loadWorkspace, persist } from "@/features/coach/store";

const mockQuery = {
  select: jest.fn(),
  eq: jest.fn(),
  update: jest.fn(),
  maybeSingle: jest.fn(),
};
const mockFrom = jest.fn();
const mockPush = jest.fn();
let mockOwner: string | undefined;

jest.mock("@/lib/supabase", () => ({
  supabase: { from: (name: string) => mockFrom(name) },
}));
jest.mock("@/lib/authContext", () => ({
  useAuth: () => ({ session: mockOwner ? { user: { id: mockOwner } } : null }),
}));
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
}));
jest.mock("@expo/vector-icons/Ionicons", () => () => null);

beforeEach(() => {
  mockOwner = "owner";
  mockFrom.mockReturnValue(mockQuery);
  mockQuery.select.mockReturnThis();
  mockQuery.eq.mockReturnThis();
  mockQuery.update.mockReturnThis();
});

describe("Coach Home header entry", () => {
  it("hides the switch while signed out without querying the workspace", () => {
    mockOwner = undefined;
    const screen = render(<CoachSwitch />);
    expect(screen.toJSON()).toBeNull();
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("opens only for the approved account and disappears immediately on account change", async () => {
    mockQuery.maybeSingle
      .mockResolvedValueOnce({ data: { owner_id: "owner" } })
      .mockResolvedValueOnce({ data: null });
    const screen = render(<CoachSwitch />);
    fireEvent.press(await screen.findByRole("button", { name: "Coach mode" }));
    expect(mockPush).toHaveBeenCalledWith("/coach");
    expect(mockQuery.eq).toHaveBeenCalledWith("owner_id", "owner");
    mockOwner = "other";
    await act(async () => screen.rerender(<CoachSwitch />));
    expect(screen.toJSON()).toBeNull();
    expect(mockQuery.eq).toHaveBeenCalledWith("owner_id", "other");
  });

  it("ignores late responses after switching to a different account", async () => {
    let resolveFirst!: (result: { data: { owner_id: string } }) => void;
    const first = new Promise((resolve) => {
      resolveFirst = resolve;
    });
    mockQuery.maybeSingle
      .mockReturnValueOnce(first)
      .mockResolvedValueOnce({ data: null });
    const screen = render(<CoachSwitch />);
    mockOwner = "other";
    await act(async () => screen.rerender(<CoachSwitch />));
    await act(async () => resolveFirst({ data: { owner_id: "owner" } }));
    expect(screen.toJSON()).toBeNull();
  });

  it("does not display a switch for an owner ID different from the current session", async () => {
    mockQuery.maybeSingle.mockResolvedValueOnce({
      data: { owner_id: "other" },
    });
    const screen = render(<CoachSwitch />);
    await act(async () => {});
    expect(screen.toJSON()).toBeNull();
  });
});

describe("Coach workspace reads and saves", () => {
  it("never provisions a workspace for an account with no grant", async () => {
    mockQuery.maybeSingle.mockResolvedValueOnce({ data: null });
    await expect(loadWorkspace("other")).resolves.toBeNull();
    expect(mockFrom).toHaveBeenCalledWith("coach_workspaces");
    expect(mockQuery.eq).toHaveBeenCalledWith("owner_id", "other");
    expect(mockQuery.update).not.toHaveBeenCalled();
  });

  it("seeds only an explicitly provisioned empty workspace, then reopens saved changes", async () => {
    mockQuery.maybeSingle
      .mockResolvedValueOnce({ data: { revision: 0, workspace: {} } })
      .mockResolvedValueOnce({
        data: { name: " Coach name ", username: "owner" },
      })
      .mockResolvedValueOnce({ data: { revision: 1 } });
    const snapshot = await loadWorkspace("owner");
    expect(snapshot?.revision).toBe(1);
    expect(snapshot?.workspace.clients.length).toBe(1);
    expect(snapshot?.workspace.clients[0]).toMatchObject({
      id: "self",
      name: "Coach name",
    });
    expect(mockQuery.eq).toHaveBeenCalledWith("id", "owner");
    expect(mockQuery.update).toHaveBeenCalledWith({
      revision: 1,
      workspace: snapshot?.workspace,
    });
    expect(mockQuery.eq).toHaveBeenCalledWith("revision", 0);
    expect(mockFrom.mock.calls).toEqual([
      ["coach_workspaces"],
      ["profiles"],
      ["coach_workspaces"],
    ]);

    mockQuery.maybeSingle.mockResolvedValueOnce({ data: snapshot });
    await expect(loadWorkspace("owner")).resolves.toEqual(snapshot);
    expect(mockQuery.update).toHaveBeenCalledTimes(1);
    expect(mockFrom).toHaveBeenCalledTimes(4);
  });

  it("uses the provisioned account's username if its name is blank", async () => {
    mockQuery.maybeSingle
      .mockResolvedValueOnce({ data: { revision: 0, workspace: {} } })
      .mockResolvedValueOnce({ data: { name: " ", username: "owner" } })
      .mockResolvedValueOnce({ data: { revision: 1 } });
    const snapshot = await loadWorkspace("owner");
    expect(snapshot?.workspace.clients[0].name).toBe("owner");
  });

  it("leaves the empty workspace untouched if the owner's profile cannot load", async () => {
    mockQuery.maybeSingle
      .mockResolvedValueOnce({ data: { revision: 0, workspace: {} } })
      .mockResolvedValueOnce({ data: null, error: { message: "offline" } });
    await expect(loadWorkspace("owner")).rejects.toThrow(/profile/i);
    expect(mockQuery.update).not.toHaveBeenCalled();
  });

  it("never overwrites an unreadable or future workspace", async () => {
    mockQuery.maybeSingle
      .mockResolvedValueOnce({ data: null, error: { message: "offline" } })
      .mockResolvedValueOnce({
        data: { revision: 5, workspace: { version: 3 } },
      });
    await expect(loadWorkspace("owner")).rejects.toThrow(/connection/i);
    await expect(loadWorkspace("owner")).rejects.toThrow(/update/i);
    expect(mockQuery.update).not.toHaveBeenCalled();
  });

  it("requires the owner and expected revision, failing closed on a conflict or loss of access", async () => {
    const w = createWorkspace("MuscleMetric");
    mockQuery.maybeSingle.mockResolvedValueOnce({ data: null });
    await expect(persist("owner", 7, w)).rejects.toThrow(/changed|expired/i);
    expect(mockFrom).toHaveBeenCalledWith("coach_workspaces");
    expect(mockQuery.update).toHaveBeenCalledWith({
      workspace: { ...w, writeId: expect.any(String) },
      revision: 8,
    });
    expect(mockQuery.eq).toHaveBeenCalledWith("owner_id", "owner");
    expect(mockQuery.eq).toHaveBeenCalledWith("revision", 7);
    expect(mockQuery.maybeSingle).toHaveBeenCalledTimes(1);
  });

  it("surfaces a failed save without silently advancing the revision", async () => {
    mockQuery.maybeSingle.mockResolvedValueOnce({
      error: { message: "offline" },
      data: null,
    });
    await expect(
      persist("owner", 10, createWorkspace("MuscleMetric")),
    ).rejects.toThrow(/save failed/i);
    expect(mockQuery.update).toHaveBeenCalledTimes(1);
  });
});

test("confirms a lost save response only against this owner, write ID and revision", async () => {
  mockQuery.maybeSingle
    .mockResolvedValueOnce({
      data: null,
      error: { message: "transport error" },
    })
    .mockResolvedValueOnce({ data: { revision: 12 } });
  const updated = await persist("owner", 11, createWorkspace("MuscleMetric"));
  expect(updated.revision).toBe(12);
  const id = mockQuery.update.mock.calls[0][0].workspace.writeId;
  expect(mockQuery.eq.mock.calls.slice(-3)).toEqual([
    ["owner_id", "owner"],
    ["revision", 12],
    ["workspace->>writeId", id],
  ]);
  expect(mockQuery.update).toHaveBeenCalledTimes(1);
});
