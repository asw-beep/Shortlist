import { Outlet, Route, Routes } from "react-router";
import { useAuth } from "./auth/AuthProvider";
import { GuestOnly, RequireSession } from "./components/Guards";
import { Layout } from "./components/Layout";
import { WakeGate } from "./components/WakeGate";
import { FeedPage } from "./pages/FeedPage";
import { ForgotPasswordPage } from "./pages/ForgotPasswordPage";
import { HomePage } from "./pages/HomePage";
import { LoginPage } from "./pages/LoginPage";
import { ProfilePage } from "./pages/ProfilePage";
import { RegisterPage } from "./pages/RegisterPage";
import { ResetPasswordPage } from "./pages/ResetPasswordPage";
import { SavedPage } from "./pages/SavedPage";
import { ApiUnavailablePage, NotFoundPage } from "./pages/StatusPages";
import { ThanksPage } from "./pages/ThanksPage";

const guest = (page: React.ReactNode) => <GuestOnly>{page}</GuestOnly>;
const member = (page: React.ReactNode) => <RequireSession>{page}</RequireSession>;

/** Every page but the home page talks to the API first: wait for it to wake, then check it. */
function NeedsApi() {
  const { status } = useAuth();
  return <WakeGate>{status === "unavailable" ? <ApiUnavailablePage /> : <Outlet />}</WakeGate>;
}

export function App() {
  return (
    <Layout>
      <Routes>
        {/* Public, and shown at once: it handles a sleeping API itself. */}
        <Route path="/" element={<HomePage />} />
        <Route element={<NeedsApi />}>
          <Route path="/login" element={guest(<LoginPage />)} />
          <Route path="/register" element={guest(<RegisterPage />)} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          {/* The emailed link lands here; the token rides after "#". */}
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/feed" element={member(<FeedPage />)} />
          <Route path="/saved" element={member(<SavedPage />)} />
          <Route path="/profile" element={member(<ProfilePage />)} />
          {/* Not behind a session: digest links land here from any browser. */}
          <Route path="/thanks" element={<ThanksPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Layout>
  );
}
