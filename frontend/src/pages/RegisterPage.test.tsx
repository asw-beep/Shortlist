import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { expect, test, vi } from "vitest";
import { AuthProvider } from "../auth/AuthProvider";
import { RegisterPage } from "./RegisterPage";

const PROBLEM = "urn:shortlist:problem:";
const USER = {
  id: "u1",
  email: "asha@example.in",
  full_name: "Asha Menon",
  role: "USER",
  account_status: "ACTIVE",
  created_at: "2026-11-01T00:00:00Z",
};

/** Register answers as given (in order, the last one repeating); log in and /users/me work. */
function fakeApi(registerAnswers: { status: number; body: unknown }[]) {
  const registered: unknown[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(String(input));
    const path = new URL(request.url, "http://localhost").pathname;
    const reply = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      });
    if (path === "/api/v1/auth/register") {
      registered.push(await request.json());
      const answer = registerAnswers.length > 1 ? registerAnswers.shift()! : registerAnswers[0]!;
      return reply(answer.status, answer.body);
    }
    if (path === "/api/v1/auth/login") return reply(200, { access_token: "t", expires_in: 900 });
    if (path === "/api/v1/users/me") return reply(200, USER);
    return reply(401, { type: "about:blank", title: "No", status: 401 });
  });
  return registered;
}

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <Routes>
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/profile" element={<p>Profile page</p>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function fillIn() {
  await userEvent.type(await screen.findByLabelText("Full name"), "Asha Menon");
  await userEvent.type(screen.getByLabelText("Email"), "asha@example.in");
  await userEvent.type(screen.getByLabelText("Password"), "correct horse battery");
}

test("anyone can sign up: no invite field, none sent", async () => {
  const registered = fakeApi([{ status: 201, body: USER }]);
  renderAt("/register");

  await fillIn();
  expect(screen.queryByLabelText("Invite code")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Create account" }));

  expect(await screen.findByText("Profile page")).toBeInTheDocument();
  expect(registered[0]).toEqual({
    email: "asha@example.in",
    full_name: "Asha Menon",
    password: "correct horse battery",
  });
});

test("an invite link still fills in and sends its code", async () => {
  const registered = fakeApi([{ status: 201, body: USER }]);
  renderAt("/register?invite=abc123");

  expect(await screen.findByLabelText("Invite code")).toHaveValue("abc123");
  await fillIn();
  await userEvent.click(screen.getByRole("button", { name: "Create account" }));

  expect(await screen.findByText("Profile page")).toBeInTheDocument();
  expect(registered[0]).toMatchObject({ invite_code: "abc123" });
});

test("when the server needs an invite, the field appears and the code is sent", async () => {
  const needsInvite = {
    status: 400,
    body: { type: `${PROBLEM}invite-required`, title: "Signing up needs an invite code right now" },
  };
  const registered = fakeApi([needsInvite, { status: 201, body: USER }]);
  renderAt("/register");

  await fillIn();
  await userEvent.click(screen.getByRole("button", { name: "Create account" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("needs an invite code");
  await userEvent.type(screen.getByLabelText("Invite code"), "  abc123 ");
  await userEvent.click(screen.getByRole("button", { name: "Create account" }));

  expect(await screen.findByText("Profile page")).toBeInTheDocument();
  expect(registered[1]).toMatchObject({ invite_code: "abc123" });
});
