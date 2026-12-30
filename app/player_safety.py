"""Reports and blocks between players: who does not meet whom, and what the operator reads.

Every function works inside the caller's transaction. A person is an account or a guest of the rooms, so the two
tables have no foreign keys: forget() removes the rows of a deleted person, prune() those of ended guests.
A report punishes nobody by itself; the operator reads it and decides. The reported person is not told who
reported them, and a blocked person is not told that they are blocked.
"""
import re
import secrets
import time

from app.cloud_store import APIError, utc

REASONS = ('name', 'contact', 'impersonation', 'harass', 'cheat', 'stall')  # the words are in web/player-safety.js
PROFILE_REASONS = REASONS[:3]  # a profile shows a name and finished games; the other three happen in a room
CLOSED = ('resolved', 'declined')
MAX_BLOCKS = 200
REPORT_DAYS = 90
GUEST_SECONDS = 86400  # a guest of the rooms lives one day, so a block with a guest is over a day later


def install(db):
    db.executescript('''
        CREATE TABLE IF NOT EXISTS player_blocks (
            id TEXT PRIMARY KEY, blocker_id TEXT NOT NULL, blocked_id TEXT NOT NULL,
            shown_name TEXT NOT NULL, created_at REAL NOT NULL, UNIQUE(blocker_id,blocked_id));
        CREATE INDEX IF NOT EXISTS player_blocks_blocked ON player_blocks(blocked_id);
        CREATE TABLE IF NOT EXISTS player_reports (
            id TEXT PRIMARY KEY, reporter_id TEXT NOT NULL, subject_id TEXT NOT NULL,
            shown_name TEXT NOT NULL, reason TEXT NOT NULL, place TEXT NOT NULL, game_id TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'new', created_at REAL NOT NULL, updated_at REAL NOT NULL);
        CREATE INDEX IF NOT EXISTS player_reports_subject ON player_reports(subject_id);
        CREATE UNIQUE INDEX IF NOT EXISTS player_reports_open ON player_reports(reporter_id,subject_id,reason,place,game_id)
            WHERE status='new';
    ''')


def _kind(person):
    from app.online_rooms import DELETED_PREFIX, GUEST_PREFIX  # that module imports this one
    return 'guest' if person.startswith(GUEST_PREFIX) else 'deleted' if person.startswith(DELETED_PREFIX) else 'account'


def block(db, blocker, blocked, name, now=None):
    others = db.execute('SELECT COUNT(*) FROM player_blocks WHERE blocker_id=? AND blocked_id!=?', (blocker, blocked)).fetchone()[0]
    if others >= MAX_BLOCKS:
        raise APIError(409, 'Danh sách chặn đã đầy. Hãy bỏ chặn bớt rồi thử lại.', 'block_limit')
    db.execute('INSERT OR IGNORE INTO player_blocks VALUES (?,?,?,?,?)',
               (secrets.token_hex(16), blocker, blocked, name, time.time() if now is None else now))


def unblock(db, blocker, block_id):
    if not db.execute('DELETE FROM player_blocks WHERE id=? AND blocker_id=?', (block_id, blocker)).rowcount:
        raise APIError(404, 'Người này không còn trong danh sách chặn.', 'block_not_found')


def blocks(db, blocker, now=None):
    """What a person sees of their own blocks: the name as they saw it, never an account id. Ended guests are left out."""
    ended, listed = (time.time() if now is None else now) - GUEST_SECONDS, []
    for row in db.execute('SELECT * FROM player_blocks WHERE blocker_id=? ORDER BY created_at DESC', (blocker,)):
        guest = _kind(row['blocked_id']) == 'guest'
        if not guest or row['created_at'] > ended:
            listed.append({'id': row['id'], 'name': row['shown_name'], 'createdAt': utc(row['created_at']), 'guest': guest})
    return listed


def blocked_by(db, person):
    return {row[0] for row in db.execute('SELECT blocked_id FROM player_blocks WHERE blocker_id=?', (person,))}


def apart(db, person):
    """Everybody this person does not meet: the people they blocked and the people who blocked them."""
    return {row[0] for row in db.execute('SELECT blocked_id FROM player_blocks WHERE blocker_id=? UNION '
                                         'SELECT blocker_id FROM player_blocks WHERE blocked_id=?', (person, person))}


def report(db, reporter, subject, name, reason, place, game_id='', now=None):
    """Kept once while it is open; sending it again gets the same answer."""
    if reason not in (PROFILE_REASONS if place == 'profile' else REASONS):
        raise APIError(400, 'Hãy chọn một lý do trong danh sách.', 'report_reason')
    now = time.time() if now is None else now
    db.execute('INSERT OR IGNORE INTO player_reports VALUES (?,?,?,?,?,?,?,?,?,?)',
               (secrets.token_hex(16), reporter, subject, name, reason, place, game_id, 'new', now, now))


def sent(db, reporter):
    """For the export of the person who sent them. What others reported about a person is not in that person's export."""
    rows = db.execute('SELECT * FROM player_reports WHERE reporter_id=? ORDER BY created_at', (reporter,))
    return [{'reason': row['reason'], 'place': row['place'], 'shownName': row['shown_name'], 'createdAt': utc(row['created_at'])} for row in rows]


def for_operator(db):
    """Reports grouped by the person they are about; people with something new come first."""
    rows = db.execute('''SELECT r.*, u.username, u.display_name, u.role, u.profile_visibility, u.profile_hidden_at,
            u.profile_hidden_reason, u.locked_until, b.username AS by_username, b.display_name AS by_name
        FROM player_reports r LEFT JOIN users u ON u.id=r.subject_id LEFT JOIN users b ON b.id=r.reporter_id
        ORDER BY r.status='new' DESC, r.created_at DESC LIMIT 1000''').fetchall()
    people, reporters = {}, {}
    for row in rows:
        subject, by = row['subject_id'], _kind(row['reporter_id'])
        person = people.setdefault(subject, {
            'id': subject, 'kind': _kind(subject), 'name': row['display_name'] or row['shown_name'], 'username': row['username'],
            'role': row['role'], 'public': row['profile_visibility'] == 'public',
            'locked': bool(row['locked_until'] and row['locked_until'] > time.time()),
            'profileHidden': {'since': utc(row['profile_hidden_at']), 'reason': row['profile_hidden_reason']} if row['profile_hidden_at'] else None,
            'new': 0, 'reports': []})
        person['new'] += row['status'] == 'new'
        reporters.setdefault(subject, set()).add(row['reporter_id'])
        person['reports'].append({
            'id': row['id'], 'reason': row['reason'], 'place': row['place'], 'status': row['status'],
            'createdAt': utc(row['created_at']), 'shownName': row['shown_name'],
            'by': {'kind': by, 'username': row['by_username'], 'name': row['by_name'] or ('Khách' if by == 'guest' else 'Người chơi đã xóa')}})
    for subject, person in people.items():
        person['reporters'] = len(reporters[subject])
    return {'people': list(people.values()), 'new': sum(person['new'] for person in people.values())}


def close(db, data):
    """The operator has decided about these reports. Newer ones about the same person stay open."""
    ids, status = data.get('reports'), data.get('status')
    if (status not in CLOSED or not isinstance(ids, list) or not 1 <= len(ids) <= 1000
            or any(not isinstance(x, str) or not re.fullmatch('[0-9a-f]{32}', x) for x in ids)):
        raise APIError(400, 'Chọn báo cáo và cách xử lý.', 'report_status')
    now = time.time()
    if not sum(db.execute('UPDATE player_reports SET status=?,updated_at=? WHERE id=?', (status, now, x)).rowcount for x in ids):
        raise APIError(404, 'Không tìm thấy báo cáo.', 'report_not_found')


def forget(db, person, stand_in):
    """A deleted person. What they reported about somebody else stays, sent by nobody."""
    db.execute('DELETE FROM player_blocks WHERE blocker_id=? OR blocked_id=?', (person, person))
    db.execute('DELETE FROM player_reports WHERE subject_id=?', (person,))
    db.execute('UPDATE player_reports SET reporter_id=? WHERE reporter_id=?', (stand_in, person))


def prune(db, now, confirm=False):
    """Blocks with a guest whose day is over, and reports past their time. Counts only, unless confirm=True."""
    from app.online_rooms import GUEST_PREFIX
    size, counts = len(GUEST_PREFIX), {}
    for name, table, rule, values in (
            ('endedGuestBlocks', 'player_blocks', 'created_at<=? AND ? IN (substr(blocker_id,1,?),substr(blocked_id,1,?))',
             (now - GUEST_SECONDS, GUEST_PREFIX, size, size)),
            ('oldReports', 'player_reports', 'created_at<=?', (now - REPORT_DAYS * 86400,))):
        counts[name] = db.execute(f'SELECT COUNT(*) FROM {table} WHERE {rule}', values).fetchone()[0]
        if confirm:
            db.execute(f'DELETE FROM {table} WHERE {rule}', values)
    return counts
