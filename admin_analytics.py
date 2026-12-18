"""Aggregate the same verified events used by the admin visitor directory."""
from datetime import date, datetime, time, timedelta, timezone

from visitor_admin import KEY, VERIFIED, source_type


def utc_stamp(value):
    return value.astimezone(timezone.utc).isoformat(timespec="seconds")


def dashboard(db, now, args):
    # Keep all panels on one read snapshot even when another request confirms a view.
    db.execute("SAVEPOINT analytics_read")
    try:
        return _aggregate(db, now, args)
    finally:
        db.execute("RELEASE analytics_read")


def _aggregate(db, now, args):
    today = now.date()
    period = args.get("period", "7")
    ranking = args.get("rank", "30")
    if ranking not in ("1", "7", "30"):
        raise ValueError("请选择日榜、周榜或月榜。")
    if period == "custom":
        try:
            start = date.fromisoformat(args.get("start", ""))
            end = date.fromisoformat(args.get("end", ""))
        except ValueError:
            raise ValueError("请选择完整日期。") from None
        if not date(1970, 1, 1) <= start <= end <= today:
            raise ValueError("请核对起止日期，结束日期最晚为今天。")
    elif period in ("7", "30", "90"):
        start, end = today - timedelta(days=int(period) - 1), today
    else:
        raise ValueError("请选择有效的统计周期。")

    def midnight(day):
        return datetime.combine(day, time.min, tzinfo=now.tzinfo)

    # Include the current second. Prior periods end at the same local time.
    def bounds(first, last, shift=0):
        stop = now + timedelta(seconds=1) if last == today else midnight(last + timedelta(days=1))
        delta = timedelta(days=shift)
        return utc_stamp(midnight(first) - delta), utc_stamp(stop - delta)

    span = (end - start).days + 1
    selected = bounds(start, end)
    scope = f"{VERIFIED} AND visited_at >= ? AND visited_at < ?"

    def totals(interval):
        row = db.execute(f"""
            SELECT COUNT(DISTINCT {KEY}) AS uv, COUNT(*) AS pv
            FROM visit_events WHERE {scope}
        """, interval).fetchone()
        return dict(row)

    # Group in SQLite so a refresh never transfers individual visit records.
    days = {(start + timedelta(days=i)).isoformat(): {"uv": 0, "pv": 0}
            for i in range(span)}
    for row in db.execute(f"""
        SELECT day, COUNT(DISTINCT {KEY}) AS uv, COUNT(*) AS pv
        FROM visit_events WHERE {scope} GROUP BY day
    """, selected):
        if row["day"] in days:
            days[row["day"]] = {"uv": row["uv"], "pv": row["pv"]}

    hours = [0] * 24
    for row in db.execute(f"""
        SELECT CAST(strftime('%H', visited_at, '+8 hours') AS INTEGER) AS hour, COUNT(*) AS n
        FROM visit_events WHERE {scope} GROUP BY hour
    """, selected):
        hours[row["hour"]] = row["n"]

    devices = {name: 0 for name in ("电脑", "手机", "平板", "未知设备")}
    sources = {name: 0 for name in ("搜索引擎", "外部链接", "无来源记录")}
    for row in db.execute(f"""
        SELECT device, referrer_host, COUNT(*) AS n FROM visit_events
        WHERE {scope} GROUP BY device, referrer_host
    """, selected):
        device = row["device"]
        devices[device if device in devices else "未知设备"] += row["n"]
        sources[source_type(row["referrer_host"])] += row["n"]

    articles = db.execute(f"""
        WITH ranked AS (
            SELECT path, COUNT(*) AS views FROM visit_events
            WHERE {scope} AND path LIKE '/posts/%' GROUP BY path
        )
        SELECT p.title, p.slug, ranked.views FROM ranked
        JOIN posts AS p ON ranked.path = '/posts/' || p.slug
        WHERE p.status = 'published' ORDER BY ranked.views DESC, p.id DESC LIMIT 5
    """, bounds(today - timedelta(days=int(ranking) - 1), today)).fetchall()
    return {
        "period": period, "rank": ranking, "start": start.isoformat(), "end": end.isoformat(),
        "today": today.isoformat(), "updated": now.strftime("%H:%M:%S"),
        "current": totals(bounds(today, today)), "yesterday": totals(bounds(today, today, 1)),
        "selected": totals(selected), "previous": totals(bounds(start, end, span)),
        "days": [dict(day=day, **counts) for day, counts in days.items()],
        "hours": hours, "devices": devices, "sources": sources,
        "articles": [dict(row) for row in articles],
    }
