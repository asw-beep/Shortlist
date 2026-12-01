"""The newest open postings a student in India can take, the same for every visitor.

No user, no ranking: this is the public preview. Ranked, explained results need an account
(app/search). Each role appears once, like in the feed: a twin on another board or a repost
under a new id is the same role, dated when the role was first seen.
"""

import uuid
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import text
from sqlalchemy.orm import Session

# One row per role (company, title in any case, place), keeping its earliest copy. The window
# count runs before LIMIT, so `total` is every role, not just the page.
LATEST = text(
    """
    WITH roles AS (
        SELECT DISTINCT ON (b.company_id, lower(p.title), coalesce(f.city, f.remote_scope))
               p.id, p.title, p.url, p.first_seen_at,
               c.name AS company, f.city, f.remote_scope, f.seniority
        FROM postings p
        JOIN posting_features f ON f.posting_id = p.id
        JOIN boards b ON b.id = p.board_id
        JOIN companies c ON c.id = b.company_id
        -- a disabled board is no longer read, so its postings could never close
        WHERE p.status = 'open' AND f.relevant AND b.enabled
        ORDER BY b.company_id, lower(p.title), coalesce(f.city, f.remote_scope),
                 p.first_seen_at, p.id
    )
    SELECT *, count(*) OVER () AS total
    FROM roles
    ORDER BY first_seen_at DESC, id
    LIMIT :limit
    """
)

# The last board read that finished; a run still in progress has no finished_at yet.
LAST_REFRESH = text("SELECT max(finished_at) FROM ingest_runs")


@dataclass(frozen=True)
class Listing:
    posting_id: uuid.UUID
    title: str
    company: str
    url: str
    city: str | None
    remote_scope: str
    seniority: str
    first_seen_at: datetime


@dataclass(frozen=True)
class Listings:
    items: list[Listing]
    total: int  # open, relevant roles in all, however many `items` holds
    refreshed_at: datetime | None


def latest_listings(db: Session, *, limit: int) -> Listings:
    rows = db.execute(LATEST, {"limit": limit}).mappings().all()
    items = [
        Listing(
            posting_id=row["id"],
            title=row["title"],
            company=row["company"],
            url=row["url"],
            city=row["city"],
            remote_scope=row["remote_scope"],
            seniority=row["seniority"],
            first_seen_at=row["first_seen_at"],
        )
        for row in rows
    ]
    total = rows[0]["total"] if rows else 0
    return Listings(items=items, total=total, refreshed_at=db.scalar(LAST_REFRESH))
