import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiWakeProvider, WakeGate, useApiAwake } from "./WakeGate";

/** The gate as the app mounts it: one provider polls, gates read it. */
function Gated({ children }: { children: React.ReactNode }) {
  return (
    <ApiWakeProvider>
      <WakeGate>{children}</WakeGate>
    </ApiWakeProvider>
  );
}

function AwakeFlag() {
  return <p>{useApiAwake() ? "awake" : "asleep"}</p>;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test("WakeGate shows waking message until health is 200", async () => {
  const answers = [503, 503, 200];
  const fetchMock = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async () => new Response("{}", { status: answers.shift() ?? 200 }));

  render(
    <Gated>
      <p>The app</p>
    </Gated>,
  );

  expect(screen.getByRole("status")).toHaveTextContent(
    "Waking the server, this takes about a minute",
  );
  await act(() => vi.advanceTimersByTimeAsync(3000));
  expect(screen.queryByText("The app")).toBeNull();
  await act(() => vi.advanceTimersByTimeAsync(3000));

  expect(screen.getByText("The app")).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(String(fetchMock.mock.calls[0]![0])).toContain("/api/v1/health");
});

test("WakeGate keeps polling when the network fails", async () => {
  const fetchMock = vi
    .spyOn(globalThis, "fetch")
    .mockRejectedValueOnce(new TypeError("offline"))
    .mockResolvedValue(new Response("{}", { status: 200 }));

  render(
    <Gated>
      <p>The app</p>
    </Gated>,
  );
  await act(() => vi.advanceTimersByTimeAsync(3000));

  expect(screen.getByText("The app")).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

test("without a provider the API counts as awake, so pages and tests need no gate", () => {
  render(<AwakeFlag />);
  expect(screen.getByText("awake")).toBeInTheDocument();
});

test("one provider polls once for every gate under it", async () => {
  const fetchMock = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response("{}", { status: 200 }));

  render(
    <ApiWakeProvider>
      <WakeGate>
        <p>First</p>
      </WakeGate>
      <WakeGate>
        <p>Second</p>
      </WakeGate>
      <AwakeFlag />
    </ApiWakeProvider>,
  );
  await act(() => vi.advanceTimersByTimeAsync(0));

  expect(screen.getByText("First")).toBeInTheDocument();
  expect(screen.getByText("Second")).toBeInTheDocument();
  expect(screen.getByText("awake")).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
