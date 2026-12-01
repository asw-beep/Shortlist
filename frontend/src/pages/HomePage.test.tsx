import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, expect, test, vi } from "vitest";
import type { Listings } from "../api/types";
import { AuthProvider } from "../auth/AuthProvider";
import { Layout } from "../components/Layout";
import { ApiWakeProvider } from "../components/WakeGate";
import { HomePage, timeAgo } from "./HomePage";

const NOW = new Date("2026-12-01T12:00:00Z").getTime();

const LISTINGS: Listings = {
  items: [
    {
      posting_id: "6f1c1e9e-0000-4000-8000-000000000001",
      title: "Backend Engineer, New Grad",
      company: "Razorpay",
      url: "https://jobs.example.com/razorpay/1",
      city: null,
      remote_scope: "remote_country",
      seniority: "new_grad",
      first_seen_at: "2026-11-30T09:00:00Z",
    },
    {
      posting_id: "6f1c1e9e-0000-4000-8000-000000000002",
      title: "Data Analyst Intern",
      company: "Atlan",
      url: "https://jobs.example.com/atlan/2",
      city: "Bengaluru",
      remote_scope: "onsite",
      seniority: "intern",
      first_seen_at: "2026-11-28T09:00:00Z",
    },
  ],
  total: 168,
  refreshed_at: "2026-12-01T10:00:00Z",
};

type Answer = { status: number; body?: unknown };

/** The API as the home page sees it. Paths not listed answer 401 (no session). */
function fakeApi(answers: Record<string, Answer>): string[] {
  const paths: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
    // The session refresh calls fetch with a relative URL string, which Request can't parse.
    const url = input instanceof Request ? input.url : String(input);
    const path = new URL(url, "http://localhost").pathname;
    paths.push(path);
    const answer = answers[path] ?? { status: 401, body: { type: "about:blank", title: "No" } };
    return new Response(answer.body === undefined ? null : JSON.stringify(answer.body), {
      status: answer.status,
      headers: { "Content-Type": "application/json" },
    });
  });
  return paths;
}

function renderHome({ wake = false } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const app = (
    <AuthProvider>
      <Layout>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/feed" element={<p>Feed page</p>} />
        </Routes>
      </Layout>
    </AuthProvider>
  );
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/"]}>
        {wake ? <ApiWakeProvider intervalMs={10}>{app}</ApiWakeProvider> : app}
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.useRealTimers();
});

test("a visitor sees the latest postings and how to sign up, without logging in", async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  fakeApi({ "/api/v1/listings": { status: 200, body: LISTINGS } });
  renderHome();

  const cards = await screen.findAllByRole("article");
  expect(cards).toHaveLength(2);
  const first = within(cards[0]!);
  expect(first.getByRole("heading", { name: "Backend Engineer, New Grad" })).toBeInTheDocument();
  expect(first.getByText("Razorpay · Remote (India) · seen yesterday")).toBeInTheDocument();
  expect(first.getByText("New grad")).toBeInTheDocument();
  expect(first.getByRole("link", { name: "Open" })).toHaveAttribute(
    "href",
    "https://jobs.example.com/razorpay/1",
  );
  expect(screen.getByText("168 open roles · refreshed 2 hours ago")).toBeInTheDocument();

  const nav = within(screen.getByRole("navigation", { name: "Main" }));
  expect(nav.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login");
  expect(nav.getByRole("link", { name: "Create account" })).toHaveAttribute("href", "/register");
  const main = within(screen.getByRole("main"));
  expect(main.getAllByRole("link", { name: "Create account" })[0]).toHaveAttribute(
    "href",
    "/register",
  );
});

test("a logged-in student goes straight to their feed", async () => {
  fakeApi({
    "/api/v1/auth/refresh": { status: 200, body: { access_token: "t", expires_in: 900 } },
    "/api/v1/users/me": {
      status: 200,
      body: {
        id: "u1",
        email: "asha@example.in",
        full_name: "Asha Menon",
        role: "USER",
        account_status: "ACTIVE",
        created_at: "2026-11-01T00:00:00Z",
      },
    },
    "/api/v1/listings": { status: 200, body: LISTINGS },
  });
  renderHome();

  expect(await screen.findByText("Feed page")).toBeInTheDocument();
});

test("the page shows at once while the server wakes, and asks for postings only after", async () => {
  const paths = fakeApi({ "/api/v1/health": { status: 503 } });
  renderHome({ wake: true });

  expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
  expect(await screen.findByText(/Waking the server/)).toBeInTheDocument();
  expect(paths).not.toContain("/api/v1/listings");
  expect(paths).not.toContain("/api/v1/auth/refresh"); // no session restore against a sleeping API
});

test("an empty catalog says so", async () => {
  fakeApi({
    "/api/v1/listings": { status: 200, body: { items: [], total: 0, refreshed_at: null } },
  });
  renderHome();

  expect(await screen.findByText(/No open postings right now/)).toBeInTheDocument();
});

test("a failed load says so and offers a retry", async () => {
  fakeApi({
    "/api/v1/listings": {
      status: 500,
      body: { type: "about:blank", title: "Internal Server Error", status: 500 },
    },
  });
  renderHome();

  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load postings");
  expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
});

test("timeAgo reads like a person", () => {
  const at = (iso: string) => timeAgo(iso, NOW);
  expect(at("2026-12-01T11:59:30Z")).toBe("just now");
  expect(at("2026-12-01T11:58:00Z")).toBe("2 minutes ago");
  expect(at("2026-12-01T11:00:00Z")).toBe("1 hour ago");
  expect(at("2026-12-01T06:00:00Z")).toBe("6 hours ago");
  expect(at("2026-11-30T06:00:00Z")).toBe("yesterday");
  expect(at("2026-11-27T12:00:00Z")).toBe("4 days ago");
});
