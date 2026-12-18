import sqlite3
import unittest
from datetime import datetime, timedelta, timezone

from admin_analytics import dashboard, utc_stamp
from visitor_admin import overview


class AnalyticsTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.row_factory = sqlite3.Row
        self.db.executescript("""
            CREATE TABLE visit_events (
                id INTEGER PRIMARY KEY, visited_at TEXT, day TEXT, visitor_hash TEXT,
                path TEXT, device TEXT, referrer_host TEXT, js_verified INTEGER, is_bot INTEGER
            );
            CREATE TABLE posts (id INTEGER PRIMARY KEY, slug TEXT, title TEXT, status TEXT);
            INSERT INTO posts VALUES (1,'a','A','published'),(2,'b','B','draft');
        """)
        self.now = datetime(2026, 1, 1, 10, 0, tzinfo=timezone(timedelta(hours=8)))

    def add(self, at, user="u", path="/posts/a", device="电脑", ref="", verified=1, bot=0):
        self.db.execute("INSERT INTO visit_events VALUES(NULL,?,?,?,?,?,?,?,?)",
                        (utc_stamp(at), at.date().isoformat(), user, path, device, ref, verified, bot))

    def test_verified_deduplication_and_ranking(self):
        self.add(self.now, ref="www.google.com")
        self.add(self.now, path="/posts/b", device="手机", ref="github.com")
        self.add(self.now, verified=0)
        self.add(self.now, bot=1)
        self.add(self.now - timedelta(days=1))
        self.add(self.now - timedelta(days=2), user="", device="other")
        self.add(self.now - timedelta(days=2), user="")
        result = dashboard(self.db, self.now, {"rank": "1"})
        self.assertEqual(result["current"], {"uv": 1, "pv": 2})
        self.assertEqual(result["selected"], {"uv": 3, "pv": 5})
        self.assertEqual(result["articles"], [{"title": "A", "slug": "a", "views": 1}])
        self.assertEqual(result["sources"], {"搜索引擎": 1, "外部链接": 1, "无来源记录": 3})
        self.assertEqual(result["devices"]["未知设备"], 1)
        self.assertEqual(sum(result["hours"]), 5)
        self.assertEqual(sum(d["uv"] for d in result["days"]), 4)
        self.assertEqual(overview(self.db, self.now)[0][1], result["current"]["uv"])
        self.assertEqual(dashboard(self.db, self.now, {"rank": "7"})["articles"][0]["views"], 4)

    def test_midnight_and_previous_cutoff(self):
        for lag in [1, 7]:
            self.add(self.now - timedelta(days=lag))
            self.add(self.now - timedelta(days=lag) + timedelta(seconds=1))
        result = dashboard(self.db, self.now, {})
        self.assertEqual(result["yesterday"]["pv"], 1)
        self.assertEqual(result["previous"]["pv"], 1)
        self.assertEqual(result["days"][-2]["pv"], 2)
        midnight = self.now.replace(hour=0)
        self.add(midnight - timedelta(seconds=1))
        self.add(midnight)
        before = dashboard(self.db, midnight - timedelta(seconds=1), {})
        after = dashboard(self.db, midnight, {})
        self.assertEqual(before["start"], "2025-12-25")
        self.assertEqual(after["start"], "2025-12-26")
        self.assertEqual(after["days"][-1], {"day": "2026-01-01", "uv": 1, "pv": 1})
        self.assertEqual(after["hours"][0], 1)
        self.assertEqual(after["hours"][23], 1)
        self.assertEqual(after["current"]["pv"], 1)

    def test_custom_and_empty(self):
        self.add(self.now - timedelta(days=1))
        for days in (7, 30, 90):
            result = dashboard(self.db, self.now, {"period": str(days)})
            self.assertEqual(len(result["days"]), days)
            self.assertEqual(result["current"]["pv"], 0)
        result = dashboard(self.db, self.now, dict(period="custom", start="2025-12-31", end="2025-12-31"))
        self.assertEqual(result["selected"]["pv"], 1)
        self.assertEqual(len(result["days"]), 1)
        for args in [dict(period="0"), dict(rank="all"), dict(period="custom"),
                     dict(period="custom", start="2026-01-01", end="2025-12-31"),
                     dict(period="custom", start="2025-12-31", end="2026-01-02")]:
            with self.assertRaises(ValueError):
                dashboard(self.db, self.now, args)
