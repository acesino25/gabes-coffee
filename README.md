# Esperando el café con Gabe ☕

Juego de navegador donde tenés que servir cafés antes de que se vuelquen. Hacé click en las tazas que se inclinan, ganás puntos por cada una que atendés y perdés vidas cuando se derraman. Los mejores puntajes se guardan en un ranking global.

## Cómo jugar

1. Ingresá tu nombre y presioná **¡JUGAR!**
2. Hacé click (o tap) en las tazas mientras se inclinan para servirlas
3. Tenés 3 vidas — cada taza que se vuelca sin atender te quita una
4. La velocidad y cantidad de tazas sube cada 10 puntos

![Menú principal](images/foto%20menu%20principal.png)

![Jugando](images/foto%20juego.png)

![Game over](images/foto%20perdedor.png)

![Ranking](images/foto%20ranking.png)

## Tecnología

| Capa | Herramienta |
|---|---|
| Frontend | HTML + CSS + JavaScript (Canvas API) |
| Backend | Python 3 + Flask |
| Base de datos | SQLite |
| Servidor de producción | Gunicorn |
| Deploy | Docker + Dokploy |

Sin frameworks de frontend, sin ORM — todo lo más directo posible.

## Correr localmente

```bash
pip install -r requirements.txt
python server.py
```

Abre `http://localhost:5000`.

## Deploy con Docker

```bash
docker build -t gabes-coffee .
docker run -p 5000:5000 -v gabes_data:/data gabes-coffee
```

El volumen `/data` guarda la base de datos entre reinicios del contenedor.
