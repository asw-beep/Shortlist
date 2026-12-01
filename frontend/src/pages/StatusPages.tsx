import { Link } from "react-router";

export function ApiUnavailablePage() {
  return (
    <section className="panel panel--narrow">
      <h1>Can't reach Shortlist</h1>
      <div className="message message--error" role="alert">
        <p>The server didn't answer. It may still be waking up.</p>
      </div>
      <button type="button" className="button" onClick={() => window.location.reload()}>
        Try again
      </button>
    </section>
  );
}

export function NotFoundPage() {
  return (
    <section className="panel panel--narrow">
      <h1>Not found</h1>
      <p>There's no page at this address.</p>
      <Link className="button" to="/">
        Go to the start
      </Link>
    </section>
  );
}
