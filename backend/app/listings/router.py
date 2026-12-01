"""GET /listings: the public preview. No login; nothing about the visitor is read or stored."""

import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Query, Response

from app.core.schemas import ResponseModel
from app.db.session import DbSession
from app.listings.service import latest_listings

router = APIRouter(tags=["listings"])

# The same answer for everyone, and postings change every six hours at most: browsers and
# shared caches may reuse it for five minutes, which also spares the free API host.
CACHE_CONTROL = "public, max-age=300"


class ListingOut(ResponseModel):
    posting_id: uuid.UUID
    title: str
    company: str
    url: str
    city: str | None
    remote_scope: str
    seniority: str
    first_seen_at: datetime


class ListingsOut(ResponseModel):
    items: list[ListingOut]
    total: int
    refreshed_at: datetime | None


@router.get("/listings", response_model=ListingsOut)
def listings(
    db: DbSession,
    response: Response,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
) -> ListingsOut:
    response.headers["Cache-Control"] = CACHE_CONTROL
    return ListingsOut.model_validate(latest_listings(db, limit=limit))
