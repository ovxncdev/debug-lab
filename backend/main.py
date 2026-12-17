"""DebugLab API backed by PostgreSQL (Psycopg 3).

Connection settings come from environment variables (normally supplied by
Compose from .env.db):

  POSTGRES_HOST      default "postgres"
  POSTGRES_PORT      default 5432
  POSTGRES_DB        default "debuglab"
  POSTGRES_USER      required
  POSTGRES_PASSWORD  required

Optional Redis (cache for /api/stats and the rate-limit demo):

  REDIS_HOST         unset = Redis disabled (stats bypass the cache)
  REDIS_PORT         default 6379

Credentials are never logged or returned by the API.
"""

import json
import logging
import os
import random
import socket
import time
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Literal

import redis
from fastapi import FastAPI, HTTPException, Query, Response
from fastapi.responses import JSONResponse
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool
from pydantic import BaseModel, Field
from redis.backoff import NoBackoff
from redis.exceptions import RedisError
from redis.retry import Retry

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("debuglab")

TELEMETRY_POINTS = 48  # one reading every 30 minutes for 24 hours
MAX_LIST_LIMIT = 1000

STATS_CACHE_KEY = "debuglab:stats:v1"
STATS_CACHE_TTL_SECONDS = 30

RATE_LIMIT_MAX_REQUESTS = 5
RATE_LIMIT_WINDOW_SECONDS = 60
RATE_LIMIT_KEY_PREFIX = "debuglab:ratelimit:v1:"

# Fixed-window counter. Runs atomically inside Redis: INCR and EXPIRE can never
# be separated, and a key that somehow lost its TTL gets one again.
RATE_LIMIT_LUA = """
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('EXPIRE', KEYS[1], ARGV[1])
end
local ttl = redis.call('TTL', KEYS[1])
if ttl < 0 then
  redis.call('EXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {current, ttl}
"""

Status = Literal["Available", "Charging", "Offline", "Faulted"]
CONNECTOR_TYPES = ["CCS1", "CHAdeMO", "J1772", "NACS"]

# Explicit column list with casts so the JSON shape matches the previous
# in-memory API regardless of the exact numeric column types.
STATION_COLUMNS = """
    id,
    name,
    city,
    operator,
    status,
    power_kw::integer           AS power_kw,
    connectors::integer         AS connectors,
    energy_today_kwh::float8    AS energy_today_kwh,
    last_seen
"""

# One search predicate, used by every list endpoint. %(pattern)s is NULL when
# there is no search term.
SEARCH_WHERE = """
    WHERE %(pattern)s::text IS NULL
       OR id::text ILIKE %(pattern)s
       OR name     ILIKE %(pattern)s
       OR city     ILIKE %(pattern)s
       OR operator ILIKE %(pattern)s
"""


def _conninfo_kwargs() -> dict:
    missing = [k for k in ("POSTGRES_USER", "POSTGRES_PASSWORD") if not os.environ.get(k)]
    if missing:
        raise RuntimeError(f"Missing required environment variables: {', '.join(missing)}")
    return {
        "host": os.environ.get("POSTGRES_HOST", "postgres"),
        "port": int(os.environ.get("POSTGRES_PORT", "5432")),
        "dbname": os.environ.get("POSTGRES_DB", "debuglab"),
        "user": os.environ["POSTGRES_USER"],
        "password": os.environ["POSTGRES_PASSWORD"],
        "application_name": f"debuglab-backend@{socket.gethostname()}",
        "connect_timeout": 5,
        "options": "-c TimeZone=UTC",  # timestamps serialise as +00:00, as before
    }


pool: ConnectionPool | None = None
redis_client: redis.Redis | None = None
rate_limit_script = None


def _create_redis_client() -> redis.Redis | None:
    host = os.environ.get("REDIS_HOST", "").strip()
    if not host:
        log.warning("REDIS_HOST is not set: Redis features are disabled (stats bypass the cache)")
        return None
    return redis.Redis(
        host=host,
        port=int(os.environ.get("REDIS_PORT", "6379")),
        socket_connect_timeout=0.5,  # a down Redis must not stall requests
        socket_timeout=0.5,
        retry=Retry(NoBackoff(), retries=1),  # one quick retry for a stale pooled socket
        health_check_interval=30,
        decode_responses=True,
        client_name=f"debuglab-backend@{socket.gethostname()}",
    )


@asynccontextmanager
async def lifespan(_: FastAPI):
    global pool, redis_client, rate_limit_script
    pool = ConnectionPool(
        kwargs={**_conninfo_kwargs(), "row_factory": dict_row},
        min_size=1,
        max_size=int(os.environ.get("DB_POOL_MAX_SIZE", "5")),
        open=False,
    )
    pool.open(wait=True, timeout=30)  # fail fast if the database is unreachable

    # Redis is optional: start even if it is down, and fall back per request.
    redis_client = _create_redis_client()
    if redis_client is not None:
        rate_limit_script = redis_client.register_script(RATE_LIMIT_LUA)
        try:
            redis_client.ping()
            log.info("Connected to Redis")
        except RedisError as exc:
            log.warning("Redis is unavailable at startup (%s): %s", type(exc).__name__, exc)
    try:
        yield
    finally:
        if redis_client is not None:
            redis_client.close()
        pool.close()


app = FastAPI(title="DebugLab API", version="3.0.0", lifespan=lifespan)


def get_pool() -> ConnectionPool:
    assert pool is not None, "Database pool is not initialised"
    return pool


class StatusUpdate(BaseModel):
    status: Status


class RateLimitDemoRequest(BaseModel):
    # Demo identifier only: letters, digits, "-" and "_", 3 to 64 characters.
    client_id: str = Field(pattern=r"^[A-Za-z0-9_-]{3,64}$")


def search_pattern(q: str) -> str | None:
    term = q.strip()
    if not term:
        return None
    # Escape LIKE wildcards so user input is matched literally.
    term = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{term}%"


def iso(value) -> str:
    return value.isoformat() if isinstance(value, datetime) else str(value)


def to_station(row: dict) -> dict:
    return {**row, "last_seen": iso(row["last_seen"])}


def connector_details(station: dict) -> list[dict]:
    # Looks up connector inventory for one station (simulated remote lookup).
    deadline = time.perf_counter() + 0.0004
    while time.perf_counter() < deadline:
        pass
    rng = random.Random(station["id"])
    return [
        {
            "connector_id": f"{station['id']}-C{n}",
            "type": rng.choice(CONNECTOR_TYPES),
            "max_kw": station["power_kw"],
            "firmware": f"v{rng.randint(1, 4)}.{rng.randint(0, 9)}.{rng.randint(0, 20)}",
        }
        for n in range(1, station["connectors"] + 1)
    ]


def telemetry(station: dict) -> list[dict]:
    rng = random.Random(f"{station['id']}-telemetry")
    start = datetime.now(timezone.utc) - timedelta(hours=24)
    return [
        {
            "timestamp": (start + timedelta(minutes=30 * n)).isoformat(),
            "power_kw": round(rng.uniform(0, station["power_kw"]), 2),
            "voltage": round(rng.uniform(380, 420), 1),
            "current_a": round(rng.uniform(0, 400), 1),
            "temperature_c": round(rng.uniform(-5, 45), 1),
            "session_id": f"{station['id']}-S{rng.randint(10000, 99999)}",
        }
        for n in range(TELEMETRY_POINTS)
    ]


@app.get("/api/health")
def health():
    with get_pool().connection() as conn:
        row = conn.execute(
            "SELECT current_database() AS database, count(*)::integer AS stations FROM stations"
        ).fetchone()
    return {"status": "ok", "container": socket.gethostname(), **row}


@app.get("/api/stats")
def get_stats(response: Response):
    # Cache-aside: try Redis, fall back to PostgreSQL, then populate Redis.
    if redis_client is None:
        response.headers["X-Cache"] = "BYPASS"
        return compute_stats()

    try:
        cached = redis_client.get(STATS_CACHE_KEY)
    except RedisError as exc:
        log.warning("Redis read failed for %s, using PostgreSQL (%s): %s", STATS_CACHE_KEY, type(exc).__name__, exc)
        response.headers["X-Cache"] = "BYPASS"
        return compute_stats()

    if cached is not None:
        try:
            stats = json.loads(cached)
            response.headers["X-Cache"] = "HIT"
            return stats
        except ValueError:
            log.warning("Ignoring unreadable cache entry %s", STATS_CACHE_KEY)

    stats = compute_stats()
    try:
        redis_client.set(STATS_CACHE_KEY, json.dumps(stats), ex=STATS_CACHE_TTL_SECONDS)
        response.headers["X-Cache"] = "MISS"
    except RedisError as exc:
        log.warning("Redis write failed for %s (%s): %s", STATS_CACHE_KEY, type(exc).__name__, exc)
        response.headers["X-Cache"] = "BYPASS"
    return stats


def invalidate_stats_cache() -> None:
    if redis_client is None:
        return
    try:
        redis_client.delete(STATS_CACHE_KEY)
    except RedisError as exc:
        # The update is already committed; the cached copy expires within the TTL.
        log.warning(
            "Could not invalidate %s (%s): %s; stats may be stale for up to %ss",
            STATS_CACHE_KEY, type(exc).__name__, exc, STATS_CACHE_TTL_SECONDS,
        )


def compute_stats() -> dict:
    with get_pool().connection() as conn:
        row = conn.execute(
            """
            SELECT count(*)::integer                                         AS total,
                   count(*) FILTER (WHERE status = 'Available')::integer     AS available,
                   count(*) FILTER (WHERE status = 'Charging')::integer      AS charging,
                   count(*) FILTER (WHERE status = 'Offline')::integer       AS offline,
                   count(*) FILTER (WHERE status = 'Faulted')::integer       AS faulted,
                   COALESCE(sum(energy_today_kwh), 0)::float8                AS energy,
                   now()                                                     AS generated_at
            FROM stations
            """
        ).fetchone()
    total = row["total"]
    online = row["available"] + row["charging"]
    return {
        "total_stations": total,
        "by_status": {
            "Available": row["available"],
            "Charging": row["charging"],
            "Offline": row["offline"],
            "Faulted": row["faulted"],
        },
        "online_percent": round(100 * online / max(total, 1), 1),
        "energy_today_kwh": round(row["energy"], 1),
        "generated_at": iso(row["generated_at"]),
    }


@app.get("/api/stations")
def list_stations(
    q: str = "",
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
):
    params = {"pattern": search_pattern(q), "limit": page_size, "offset": (page - 1) * page_size}
    with get_pool().connection() as conn:
        # Count and page come from the same snapshot.
        conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
        total = conn.execute(f"SELECT count(*)::integer AS n FROM stations {SEARCH_WHERE}", params).fetchone()["n"]
        rows = conn.execute(
            f"SELECT {STATION_COLUMNS} FROM stations {SEARCH_WHERE} ORDER BY id LIMIT %(limit)s OFFSET %(offset)s",
            params,
        ).fetchall()
    return {"total": total, "page": page, "page_size": page_size, "items": [to_station(r) for r in rows]}


@app.get("/api/stations/all")
def list_all_stations(q: str = "", limit: int = Query(500, ge=1, le=MAX_LIST_LIMIT)):
    with get_pool().connection() as conn:
        rows = conn.execute(
            f"SELECT {STATION_COLUMNS} FROM stations {SEARCH_WHERE} ORDER BY id LIMIT %(limit)s",
            {"pattern": search_pattern(q), "limit": limit},
        ).fetchall()
    return {"total": len(rows), "items": [to_station(r) for r in rows]}


@app.get("/api/stations/detailed")
def list_detailed_stations(q: str = ""):
    with get_pool().connection() as conn:
        rows = conn.execute(
            f"SELECT {STATION_COLUMNS} FROM stations {SEARCH_WHERE} ORDER BY id",
            {"pattern": search_pattern(q)},
        ).fetchall()
    items = []
    for row in rows:
        station = to_station(row)
        items.append({
            **station,
            "connector_details": connector_details(station),
            "telemetry": telemetry(station),
        })
    return {"total": len(items), "items": items}


@app.patch("/api/stations/{station_id}")
def update_station_status(station_id: str, body: StatusUpdate):
    with get_pool().connection() as conn:
        # The pool's connection context commits on success and rolls back on error.
        row = conn.execute(
            f"""
            UPDATE stations
               SET status = %(status)s, last_seen = now()
             WHERE id = %(id)s
            RETURNING {STATION_COLUMNS}
            """,
            {"status": body.status, "id": station_id},
        ).fetchone()
    # Leaving the `with` block has committed the transaction (or raised).
    if row is None:
        raise HTTPException(status_code=404, detail="Station not found")
    invalidate_stats_cache()
    return to_station(row)


@app.post("/api/demo/rate-limit")
def rate_limit_demo(body: RateLimitDemoRequest):
    # DEMO ONLY: client_id is whatever the caller sends. It is not authenticated.
    if redis_client is None or rate_limit_script is None:
        raise HTTPException(status_code=503, detail="Rate limiting is unavailable: Redis is not configured.")
    key = f"{RATE_LIMIT_KEY_PREFIX}{body.client_id}"
    try:
        count, ttl = rate_limit_script(keys=[key], args=[RATE_LIMIT_WINDOW_SECONDS])
    except RedisError as exc:
        log.warning("Rate-limit demo failed, Redis unavailable (%s): %s", type(exc).__name__, exc)
        raise HTTPException(status_code=503, detail="Rate limiting is unavailable: Redis is not reachable.")

    count, ttl = int(count), max(int(ttl), 0)
    headers = {
        "X-RateLimit-Limit": str(RATE_LIMIT_MAX_REQUESTS),
        "X-RateLimit-Remaining": str(max(RATE_LIMIT_MAX_REQUESTS - count, 0)),
        "X-RateLimit-Reset": str(ttl),
    }
    payload = {
        "client_id": body.client_id,
        "request_number": count,
        "limit": RATE_LIMIT_MAX_REQUESTS,
        "window_seconds": RATE_LIMIT_WINDOW_SECONDS,
        "reset_in_seconds": ttl,
    }
    if count > RATE_LIMIT_MAX_REQUESTS:
        headers["Retry-After"] = str(ttl)
        return JSONResponse(status_code=429, headers=headers, content={**payload, "allowed": False, "detail": "Too many requests"})
    return JSONResponse(status_code=200, headers=headers, content={**payload, "allowed": True})


@app.post("/api/reset", status_code=501)
def reset_data():
    # Intentionally disabled: the data now lives in a shared PostgreSQL table.
    # A database-backed reset needs its own design (seed source, locking, audit).
    raise HTTPException(
        status_code=501,
        detail="Reset is disabled while station data is stored in PostgreSQL.",
    )