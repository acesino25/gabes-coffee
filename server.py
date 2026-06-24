from flask import Flask, jsonify, request, send_from_directory
import sqlite3
import os

app = Flask(__name__, static_folder='static')
DB_PATH = os.environ.get('DB_PATH', os.path.join(os.path.dirname(__file__), 'scores.db'))

_db_dir = os.path.dirname(DB_PATH)
if _db_dir:
    os.makedirs(_db_dir, exist_ok=True)


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_db()
    conn.execute('''
        CREATE TABLE IF NOT EXISTS scores (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            player_name TEXT NOT NULL,
            score INTEGER NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    ''')
    conn.commit()
    conn.close()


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


@app.route('/api/scores', methods=['POST'])
def save_score():
    data = request.get_json(silent=True)
    if not data or 'player_name' not in data or 'score' not in data:
        return jsonify({'error': 'Datos invalidos'}), 400
    name = str(data['player_name'])[:30].strip()
    score = int(data['score'])
    if not name:
        return jsonify({'error': 'Nombre requerido'}), 400
    conn = get_db()
    conn.execute('INSERT INTO scores (player_name, score) VALUES (?, ?)', (name, score))
    conn.commit()
    conn.close()
    return jsonify({'success': True})


init_db()

if __name__ == '__main__':
    print('\n  Cafe Rush corriendo en http://localhost:5000\n')
    app.run(debug=False, port=5000)
