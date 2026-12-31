"""How many browsers did something on a day: sums only, never who.

A browser sends the names of what it did, each at most once a day (web/usage.js). The request is read without the session,
and nothing but the sums is kept. They come from browsers, so they are a hint and no proof.
"""
from datetime import datetime, timedelta, timezone

from app.cloud_store import APIError

RETURNS = ('next-day', 'first-week', 'later')  # back 1 day, 2 to 7 days, or more than 7 days after the first day
NAMES = ('open', 'start', 'finish', 'review', 'think', 'practice', *RETURNS)
DAILY_LIMIT = 600  # requests a day from one network address; a class may share one
VIETNAM = timezone(timedelta(hours=7))


def install(db):
    db.execute('CREATE TABLE IF NOT EXISTS daily_counts (day TEXT NOT NULL, name TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(day,name))')


def add(db, data, now):
    names = data.get('names')
    if (set(data) != {'names'} or not isinstance(names, list) or not names or not all(isinstance(name, str) and name in NAMES for name in names)
            or len(set(names)) != len(names) or len(set(names) & set(RETURNS)) > 1):
        raise APIError(400, 'Không đọc được số đếm.', 'usage_invalid')
    day = datetime.fromtimestamp(now, VIETNAM).date().isoformat()
    db.executemany('INSERT INTO daily_counts VALUES (?,?,1) ON CONFLICT(day,name) DO UPDATE SET count=count+1', [(day, name) for name in names])


def table(db, now, days=30):
    """The days with a count, newest first. 'new' is the browsers that opened the page and were not back from an earlier day."""
    since, found = (datetime.fromtimestamp(now, VIETNAM).date() - timedelta(days=days - 1)).isoformat(), {}
    for row in db.execute('SELECT * FROM daily_counts WHERE day>=? ORDER BY day DESC', (since,)):
        found.setdefault(row['day'], dict.fromkeys(NAMES, 0))[row['name']] = row['count']
    return [{'day': day, **counts, 'new': max(0, counts['open'] - sum(counts[name] for name in RETURNS))} for day, counts in found.items()]
