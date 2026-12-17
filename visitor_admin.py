"""Read-only views of verified page events for the admin visitor directory."""
from datetime import date, timedelta, timezone
from functools import lru_cache
from urllib.parse import urlencode

from flask import abort, render_template, request, url_for


VERIFIED = "is_bot = 0 AND js_verified = 1"
KEY = "COALESCE(NULLIF(visitor_hash, ''), 'event:' || id)"
PER_PAGE = 40
HISTORY_PAGE = 30
PERIODS = {"all": "全部", "today": "今日", "yesterday": "昨日",
           "week": "近 7 天", "month": "近 30 天", "custom": "自定义"}
SORTS = {
    "recent": ("最近访问", "visited_at DESC"),
    "views": ("浏览量最多", "views DESC, visited_at DESC"),
    "days": ("活跃天数最多", "days DESC, visited_at DESC"),
    "first": ("最早访问", "first_seen ASC"),
}
FILTERS = {
    "device": ("设备", ["电脑", "手机", "平板", "未知设备"]),
    "browser": ("浏览器", ["Chrome", "Safari", "Edge", "Firefox", "Opera", "未知"]),
    "source": ("来源", ["搜索引擎", "外部链接", "无来源记录"]),
    "views": ("浏览量", ["1 次", "2–5 次", "6–20 次", "21 次及以上"]),
}
SEARCH_HOSTS = ("baidu.com", "bing.com", "google.com", "google.com.hk", "google.co.jp",
                "google.co.uk", "google.cn", "sogou.com", "so.com", "duckduckgo.com",
                "yahoo.com", "yandex.com", "sm.cn")


def source_type(host):
    if not host:
        return "无来源记录"
    host = host.lower().rstrip(".")
    if any(host == s or host.endswith("." + s) for s in SEARCH_HOSTS):
        return "搜索引擎"
    return "外部链接"


def overview(db, now):
    today = now.date()
    yesterday = today - timedelta(days=1)
    cutoff = (now - timedelta(days=1)).astimezone(timezone.utc).isoformat(timespec="seconds")
    totals = db.execute(f"""
        SELECT COUNT(DISTINCT {KEY}) AS visitors, COUNT(*) AS views,
               COUNT(DISTINCT CASE WHEN day=:today THEN {KEY} END) AS today,
               COUNT(CASE WHEN day=:today THEN 1 END) AS today_views,
               COUNT(DISTINCT CASE WHEN day=:yesterday AND visited_at<=:cutoff THEN {KEY} END) AS previous,
               COUNT(CASE WHEN day=:yesterday AND visited_at<=:cutoff THEN 1 END) AS previous_views
          FROM visit_events WHERE {VERIFIED}
    """, dict(today=today.isoformat(), yesterday=yesterday.isoformat(), cutoff=cutoff)).fetchone()
    return [
        ("今日访客", totals["today"], "people", totals["previous"]),
        ("今日浏览量", totals["today_views"], "views", totals["previous_views"]),
        ("累计访客", totals["visitors"], "trend", None),
        ("累计浏览量", totals["views"], "total", None),
    ]


def date_range(period, today):
    if period == "custom":
        try:
            start, end = (date.fromisoformat(request.args.get(k, "")) for k in ("start", "end"))
            if start <= end:
                return start, end
        except ValueError:
            pass
        return None
    if period == "yesterday":
        return (today - timedelta(days=1),) * 2
    return today - timedelta(days={"week": 6, "month": 29}.get(period, 0)), today


def identity(row):
    return "V-" + row["visitor_hash"][:8].upper() if row["visitor_hash"] else f"匿名 #{row['id']}"


def page_info(db, label):
    @lru_cache(maxsize=100)
    def resolve(path):
        title = "文章分类" if path == "/categories" else label(path, db)
        # Only site pages may be opened from the directory.
        safe = (path in {"/", "/articles", "/categories", "/projects", "/notes", "/archive",
                         "/about", "/uses", "/garden", "/study-notes", "/colophon", "/toolbox"}
                or path.startswith(("/posts/", "/projects/", "/study-notes/")))
        return {"title": title or "未知页面", "url": path if safe else None}
    return resolve


def directory(db, now, label):
    args = request.args
    period = args.get("period", "all")
    period = period if period in PERIODS else "all"
    sort = args.get("sort", "recent")
    sort = sort if sort in SORTS else "recent"
    query = args.get("q", "").strip()[:80]
    selected = {k: args[k] for k, (_, values) in FILTERS.items() if args.get(k) in values}
    bounds = date_range(period, now.date())
    dates = dict(zip(("start", "end"), (d.isoformat() for d in bounds))) if bounds else {}
    params = {**selected, **dates}
    restrict = "" if period == "all" else ("AND day BETWEEN :start AND :end" if dates else "AND 0")
    where = []
    if query:
        term = query[2:] if query.upper().startswith("V-") else query
        params["term"] = term.lower()
        where.append("""(instr(lower(substr(visitor_hash,1,8)),:term)
                      OR instr(lower(device || ' ' || browser || ' ' || operating_system),:term)
                      OR (visitor_hash='' AND instr('匿名 #' || id,:term)))""")
    if "device" in selected:
        where.append("device=:device")
    if "browser" in selected:
        where.append("browser_name=:browser")
    if "source" in selected:
        db.create_function("visitor_source", 1, source_type)
        where.append("visitor_source(origin)=:source")
    if "views" in selected:
        where.append(("views=1", "views BETWEEN 2 AND 5", "views BETWEEN 6 AND 20", "views>=21")[
            FILTERS["views"][1].index(selected["views"])])
    # Group before filtering so a match retains all views in the chosen period.
    sql = f"""
        WITH scoped AS (
            SELECT id, {KEY} AS vkey, day, visited_at, referrer_host
              FROM visit_events WHERE {VERIFIED} {restrict}
        ), ranked AS (
            SELECT *, ROW_NUMBER() OVER (
                       PARTITION BY vkey ORDER BY visited_at DESC, id DESC) AS recency,
                   FIRST_VALUE(referrer_host) OVER (
                       PARTITION BY vkey ORDER BY referrer_host='', visited_at, id) AS origin
              FROM scoped
        ), grouped AS (
            SELECT COUNT(*) AS views, COUNT(DISTINCT day) AS days, MIN(visited_at) AS first_seen,
                   MAX(origin) AS origin, MAX(CASE WHEN recency=1 THEN id END) AS latest_id
              FROM ranked GROUP BY vkey
        ), visitors AS (
            SELECT e.id, e.visitor_hash, e.visited_at, e.path, e.device, e.browser, e.operating_system,
                   substr(e.browser,1,instr(e.browser || ' ',' ')-1) AS browser_name,
                   g.views, g.days, g.first_seen, g.origin
              FROM grouped g JOIN visit_events e ON e.id=g.latest_id
        ) SELECT *, COUNT(*) OVER () AS total FROM visitors
          WHERE {" AND ".join(where) or "1"} ORDER BY {SORTS[sort][1]}, id DESC
          LIMIT {PER_PAGE} OFFSET :offset
    """
    page = min(10**8, max(1, args.get("page", 1, type=int)))

    def fetch(n):
        return db.execute(sql, {**params, "offset": (n-1)*PER_PAGE}).fetchall()

    rows = fetch(page)
    if not rows and page > 1:
        rows = fetch(1)
        page = max(1, (rows[0]["total"] + PER_PAGE-1)//PER_PAGE) if rows else 1
        if page > 1:
            rows = fetch(page)
    total = rows[0]["total"] if rows else 0
    pages = max(1, (total + PER_PAGE-1)//PER_PAGE)
    resolve = page_info(db, label)
    visits = [dict(row, code=identity(row), content=resolve(row["path"])) for row in rows]
    state = dict(period=period, q=query, sort=sort, **selected)
    if period == "custom":
        state.update(dates)

    def link(**changes):
        options = {**state, **changes}
        if options["period"] != "custom":
            options.pop("start", None)
            options.pop("end", None)
        return url_for("admin_visitors") + "?" + urlencode({k: v for k, v in options.items() if v})

    return render_template("admin_visitors.html", metrics=overview(db, now), visits=visits,
                           total=total, page=page, pages=pages, link=link, query=query,
                           filters=FILTERS, selected=selected, periods=PERIODS, period=period,
                           sorts=SORTS, sort=sort, dates=dates, today=now.date().isoformat())


def detail(db, event_id, label):
    anchor = db.execute(f"SELECT visitor_hash FROM visit_events WHERE id=? AND {VERIFIED}", (event_id,)).fetchone()
    if not anchor:
        abort(404)
    key = anchor["visitor_hash"]
    match = "visitor_hash=?" if key else "id=?"
    scope = f"FROM visit_events WHERE {VERIFIED} AND {match}"
    args = (key or event_id,)
    latest = db.execute(f"SELECT id, visitor_hash, visited_at, device, operating_system, browser, screen_size, language {scope} ORDER BY visited_at DESC,id DESC LIMIT 1", args).fetchone()
    stats = db.execute(f"""SELECT COUNT(*) AS views, COUNT(DISTINCT day) AS days,
                         COUNT(DISTINCT path) AS pages, MIN(visited_at) AS first_seen
                         {scope}""", args).fetchone()
    source = db.execute(f"""SELECT referrer_host {scope} AND referrer_host<>''
                             ORDER BY visited_at,id LIMIT 1""", args).fetchone()
    offset = min(10**8, max(0, request.args.get("offset", 0, type=int)))
    # Collapse consecutive refreshes only within the same local calendar day.
    rows = db.execute(f"""
        WITH ordered AS (
            SELECT path, day, visited_at, ROW_NUMBER() OVER w AS position,
                   ROW_NUMBER() OVER w - ROW_NUMBER() OVER (
                       PARTITION BY day,path ORDER BY visited_at DESC,id DESC) AS run
              {scope} WINDOW w AS (ORDER BY visited_at DESC,id DESC)
        )
        SELECT day, path, COUNT(*) AS hits, MAX(visited_at) AS stamp, MIN(position) AS first_position
          FROM ordered GROUP BY day,path,run ORDER BY first_position LIMIT ? OFFSET ?
    """, (*args, HISTORY_PAGE+1, offset)).fetchall()
    resolve = page_info(db, label)
    timeline = [dict(r, content=resolve(r["path"])) for r in rows[:HISTORY_PAGE]]
    return render_template("_visitor_detail.html", visitor=latest, stats=stats, code=identity(latest),
                           source=source[0] if source else "无来源记录", timeline=timeline,
                           offset=offset, event_id=event_id, more=offset+HISTORY_PAGE if len(rows)>HISTORY_PAGE else None)
