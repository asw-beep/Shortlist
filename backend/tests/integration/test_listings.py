"""GET /listings: the public preview of the newest postings, for visitors without an account."""

from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.catalog.models import IngestRun
from tests.integration.factories import make_board, make_company
from tests.integration.search_helpers import NOW, job

pytestmark = pytest.mark.integration

LISTINGS = "/api/v1/listings"


def titles(response) -> list[str]:
    return [item["title"] for item in response.json()["items"]]


def test_listings_need_no_login_and_show_the_newest_first(api: TestClient, db: Session) -> None:
    job(db, "Data Analyst Intern", company="Atlan", first_seen_at=NOW - timedelta(days=3))
    newest = job(
        db,
        "Backend Engineer, New Grad",
        company="Razorpay",
        city=None,
        remote_scope="remote_country",
        seniority="new_grad",
        first_seen_at=NOW - timedelta(days=1),
    )

    response = api.get(LISTINGS)

    assert response.status_code == 200
    assert titles(response) == ["Backend Engineer, New Grad", "Data Analyst Intern"]
    first = response.json()["items"][0]
    assert set(first) == {
        "posting_id",
        "title",
        "company",
        "url",
        "city",
        "remote_scope",
        "seniority",
        "first_seen_at",
    }
    assert (first["posting_id"], first["company"], first["city"]) == (
        str(newest.id),
        "Razorpay",
        None,
    )
    assert (first["remote_scope"], first["seniority"]) == ("remote_country", "new_grad")
    assert response.json()["total"] == 2


def test_listings_leave_out_closed_irrelevant_and_unread_postings(
    api: TestClient, db: Session
) -> None:
    job(db, "Python Backend Intern")
    job(db, "Regional Sales Lead", relevant=False)
    job(db, "Closed Intern", status="closed", closed_at=NOW)
    job(db, "Disabled Board Intern", board=make_board(db, enabled=False))

    response = api.get(LISTINGS)

    assert titles(response) == ["Python Backend Intern"]
    assert response.json()["total"] == 1


def test_a_role_posted_on_two_boards_is_listed_once(api: TestClient, db: Session) -> None:
    company = make_company(db, name="Atlan")
    older = NOW - timedelta(days=2)
    first = job(db, "ML Intern", board=make_board(db, company), first_seen_at=older)
    job(db, "ml intern", board=make_board(db, company, ats="lever"), first_seen_at=NOW)

    response = api.get(LISTINGS)

    # One row per role, dated when the role was first seen: a repost is not a new role.
    assert [item["posting_id"] for item in response.json()["items"]] == [str(first.id)]
    assert response.json()["total"] == 1


def test_limit_caps_the_items_but_not_the_total(api: TestClient, db: Session) -> None:
    for days in range(3):
        job(db, f"Intern {days}", first_seen_at=NOW - timedelta(days=days))

    response = api.get(LISTINGS, params={"limit": 2})

    assert titles(response) == ["Intern 0", "Intern 1"]
    assert response.json()["total"] == 3
    assert api.get(LISTINGS, params={"limit": 0}).status_code == 422
    assert api.get(LISTINGS, params={"limit": 51}).status_code == 422


def test_refreshed_at_is_when_the_last_board_read_finished(api: TestClient, db: Session) -> None:
    assert api.get(LISTINGS).json() == {"items": [], "total": 0, "refreshed_at": None}

    db.add(IngestRun(started_at=NOW - timedelta(hours=7), finished_at=NOW - timedelta(hours=6)))
    db.add(IngestRun(started_at=NOW - timedelta(minutes=9), finished_at=NOW))
    db.add(IngestRun(started_at=NOW + timedelta(minutes=1), finished_at=None))  # still running
    db.flush()

    refreshed = api.get(LISTINGS).json()["refreshed_at"]
    assert refreshed.replace("Z", "+00:00").startswith(NOW.isoformat()[:19])


def test_listings_may_be_cached_for_five_minutes(api: TestClient) -> None:
    # Public data only, the same for everyone: browsers and shared caches may reuse it.
    assert api.get(LISTINGS).headers["cache-control"] == "public, max-age=300"
