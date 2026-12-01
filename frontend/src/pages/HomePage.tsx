/**
 * The public front door: what Shortlist is, the newest postings, and how to sign up. It needs
 * no account and shows at once, even while the free API host is still waking; only the list
 * waits for the API. A logged-in student goes straight to their feed instead.
 */
import { useQuery } from "@tanstack/react-query";
import { Link, Navigate } from "react-router";
import { api, unwrap } from "../api/client";
import { describeError } from "../api/problem";
import type { Listing, Listings } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { daysAgo, place } from "../components/JobCard";
import { WakingNotice, useApiAwake } from "../components/WakeGate";

const PREVIEW_SIZE = 20;

const LEVEL: Record<string, string> = {
  intern: "Intern",
  new_grad: "New grad",
  entry: "Entry level",
};

function fetchListings(): Promise<Listings> {
  return unwrap(api.GET("/api/v1/listings", { params: { query: { limit: PREVIEW_SIZE } } }));
}

/** "just now", "5 minutes ago", "3 hours ago", then days as daysAgo words them. */
export function timeAgo(iso: string, now = Date.now()): string {
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  return daysAgo(iso, now);
}

export function HomePage() {
  const { status } = useAuth();
  const awake = useApiAwake();
  const listings = useQuery({
    queryKey: ["listings"],
    queryFn: fetchListings,
    enabled: awake, // asking a sleeping API would only hang until the proxy gives up
    staleTime: 5 * 60_000, // the API lets caches keep it five minutes too
  });

  if (status === "signed-in") return <Navigate to="/feed" replace />;

  return (
    <div className="home">
      <section className="hero" aria-labelledby="hero-title">
        <p className="cap">Live job feed · India</p>
        <h1 id="hero-title">Internships and early-career roles in software, ML and data.</h1>
        <p className="hero__lede">
          Shortlist reads public company job boards every six hours and keeps the roles a student in
          India can actually take. The newest are below. Create an account to have them ranked
          against your skills, with the reasons behind every score.
        </p>
        <div className="actions">
          <Link className="button" to="/register">
            Create account
          </Link>
          <Link className="button button--quiet" to="/login">
            Log in
          </Link>
        </div>
      </section>

      <section className="latest" aria-labelledby="latest-title">
        <div className="feed-head">
          <h2 id="latest-title">Latest postings</h2>
          {listings.data && listings.data.total > 0 && (
            <p className="cap latest__count">{summary(listings.data)}</p>
          )}
        </div>
        {!awake ? (
          <WakingNotice inline />
        ) : listings.isPending ? (
          <p className="muted" role="status">
            Loading postings…
          </p>
        ) : listings.isError ? (
          <>
            <div className="message message--error" role="alert">
              <p>Couldn't load postings. {describeError(listings.error)}</p>
            </div>
            <button
              type="button"
              className="button button--quiet"
              onClick={() => void listings.refetch()}
            >
              Try again
            </button>
          </>
        ) : listings.data.items.length === 0 ? (
          <p className="empty">No open postings right now. New ones arrive every six hours.</p>
        ) : (
          <div className="jobs">
            {listings.data.items.map((listing) => (
              <ListingCard key={listing.posting_id} listing={listing} />
            ))}
          </div>
        )}
      </section>

      <section className="panel upsell" aria-labelledby="upsell-title">
        <h2 id="upsell-title">With an account</h2>
        <ul className="upsell__list">
          <li>A match score on every posting, from your skills, level and cities.</li>
          <li>Why: the six factors behind each score, and the skills worth learning.</li>
          <li>Search, save and dismiss. The ranking learns from both.</li>
          <li>A weekly email digest, if you want one.</li>
        </ul>
        <div className="actions">
          <Link className="button button--quiet" to="/register">
            Create account
          </Link>
        </div>
      </section>
    </div>
  );
}

function summary({ total, refreshed_at }: Listings): string {
  const roles = `${total} open role${total === 1 ? "" : "s"}`;
  return refreshed_at ? `${roles} · refreshed ${timeAgo(refreshed_at)}` : roles;
}

/** A posting without a score: who, where, when, and a link to apply on the company's board. */
function ListingCard({ listing }: { listing: Listing }) {
  const level = LEVEL[listing.seniority];
  return (
    // One compact row: no score or Why to make room for, so the key sits beside the title.
    <article className="job listing">
      <div className="job__id">
        <p className="cap job__meta">
          {listing.company} · {place(listing.city, listing.remote_scope)} · seen{" "}
          {daysAgo(listing.first_seen_at)}
        </p>
        <h3 className="job__title">{listing.title}</h3>
      </div>
      <div className="listing__side">
        {level && <span className="badge listing__level">{level}</span>}
        <a className="key" href={listing.url} target="_blank" rel="noopener noreferrer">
          Open
        </a>
      </div>
    </article>
  );
}
