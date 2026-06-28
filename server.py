from flask import Flask, jsonify, request, send_from_directory
import sqlite3
import os
import secrets
import time
from collections import defaultdict

app = Flask(__name__, static_folder='static')
DB_PATH = os.environ.get('DB_PATH', os.path.join(os.path.dirname(__file__), 'scores.db'))

_db_dir = os.path.dirname(DB_PATH)
if _db_dir:
    os.makedirs(_db_dir, exist_ok=True)

# One-time session tokens: token -> {player_name, start_time}
_sessions: dict = {}
# Rate-limit buckets: key -> [timestamp, ...]
_rate_buckets: dict = defaultdict(list)

# Fastest possible cup spawn at max difficulty (ms) — sets the ceiling on score/second
_MIN_SPAWN_MS = 1100
_SESSION_EXPIRY_S = 3600
_HARD_SCORE_CAP = 10_000


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_db()
    conn.execute('''
        CREATE TABLE IF NOT EXISTS scores (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            player_name TEXT NOT NULL UNIQUE,
            score INTEGER NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    ''')
    # Migration: deduplicate legacy rows keeping the best score per player
    conn.execute('''
        DELETE FROM scores WHERE id NOT IN (
            SELECT id FROM (
                SELECT id,
                       ROW_NUMBER() OVER (PARTITION BY player_name ORDER BY score DESC, id ASC) AS rn
                FROM scores
            ) WHERE rn = 1
        )
    ''')
    # Ensure unique index exists for tables created before this constraint was added
    conn.execute('CREATE UNIQUE INDEX IF NOT EXISTS idx_scores_player ON scores(player_name)')
    conn.commit()
    conn.close()


def _client_ip() -> str:
    forwarded = request.headers.get('X-Forwarded-For', '')
    return (forwarded.split(',')[0].strip() or request.remote_addr or 'unknown')


def _rate_ok(bucket: str, window: int = 60, max_hits: int = 5) -> bool:
    now = time.time()
    hits = _rate_buckets[bucket]
    _rate_buckets[bucket] = [t for t in hits if now - t < window]
    if len(_rate_buckets[bucket]) >= max_hits:
        return False
    _rate_buckets[bucket].append(now)
    return True


def _purge_sessions():
    cutoff = time.time() - _SESSION_EXPIRY_S
    expired = [tok for tok, s in _sessions.items() if s['start_time'] < cutoff]
    for tok in expired:
        del _sessions[tok]


@app.route('/')
def index():
    return send_from_directory('.', 'index.html')


@app.route('/personaje.png')
def personaje():
    return send_from_directory('.', 'personaje.png')


@app.route('/api/scores', methods=['GET'])
def get_scores():
    conn = get_db()
    rows = conn.execute(
        'SELECT player_name, score, created_at FROM scores ORDER BY score DESC LIMIT 10'
    ).fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])


@app.route('/api/game/start', methods=['POST'])
def start_game():
    data = request.get_json(silent=True)
    if not data or 'player_name' not in data:
        return jsonify({'error': 'Nombre requerido'}), 400

    name = str(data['player_name'])[:30].strip()
    if not name:
        return jsonify({'error': 'Nombre requerido'}), 400

    ip = _client_ip()
    if not _rate_ok(f'{ip}:start', window=60, max_hits=10):
        return jsonify({'error': 'Demasiadas solicitudes'}), 429

    _purge_sessions()
    token = secrets.token_urlsafe(32)
    _sessions[token] = {'player_name': name, 'start_time': time.time()}
    return jsonify({'token': token})


@app.route('/api/scores', methods=['POST'])
def save_score():
    data = request.get_json(silent=True)
    if not data or 'player_name' not in data or 'score' not in data or 'token' not in data:
        return jsonify({'error': 'Datos invalidos'}), 400

    token = str(data['token'])
    # Atomically pop the token so concurrent requests with the same token
    # cannot both pass validation (TOCTOU prevention).
    session = _sessions.pop(token, None)
    if not session:
        return jsonify({'error': 'Sesion invalida'}), 403

    name = str(data['player_name'])[:30].strip()
    if not name or name != session['player_name']:
        return jsonify({'error': 'Sesion invalida'}), 403

    elapsed_s = time.time() - session['start_time']
    if elapsed_s < 3:
        return jsonify({'error': 'Partida invalida'}), 400

    try:
        score = int(data['score'])
    except (ValueError, TypeError, OverflowError):
        return jsonify({'error': 'Puntuacion invalida'}), 400

    if score < 0:
        return jsonify({'error': 'Puntuacion invalida'}), 400

    # Maximum cups a human could physically serve given elapsed time
    max_plausible = min(int(elapsed_s * 1000 / _MIN_SPAWN_MS) + 5, _HARD_SCORE_CAP)
    if score > max_plausible:
        return jsonify({'error': 'Puntuacion invalida'}), 400

    ip = _client_ip()
    if not _rate_ok(f'{ip}:score', window=60, max_hits=5):
        return jsonify({'error': 'Demasiadas solicitudes'}), 429

    conn = get_db()
    conn.execute('''
        INSERT INTO scores (player_name, score) VALUES (?, ?)
        ON CONFLICT(player_name) DO UPDATE
            SET score = excluded.score,
                created_at = CURRENT_TIMESTAMP
            WHERE excluded.score > scores.score
    ''', (name, score))
    conn.commit()
    conn.close()
    return jsonify({'success': True})


init_db()

if __name__ == '__main__':
    print('\n  Cafe Rush corriendo en http://localhost:5000\n')
    app.run(debug=False, port=5000)
