# Nodos

Mapa 3D interactivo de la demanda eléctrica y el costo marginal en las subestaciones del Sistema Eléctrico Nacional de Chile, con datos del Coordinador Eléctrico Nacional que **se actualizan solos** mientras la app está corriendo, y una **proyección propia de demanda** comparada contra el pronóstico del CEN.

> Fuente: Coordinador Eléctrico Nacional (CEN) - Datos Abiertos

## Cómo funciona

```
API SIP (CEN) ──┐                        ┌─ dbt build (tests) ─┐
                ├─ descargar ─ Parquet ──┤                     ├─ proyección ─ data/nodos.duckdb ─ API ─ mapa
Infotécnica ────┘   (caché por día)      └─ geo (coordenadas) ─┘  (scikit-learn)
```

1. **Descargar** (`nodos/sip.py`): API SIP con caché diaria en Parquet, control de velocidad, reintentos y días provisionales.
2. **Ubicar** (`nodos/infotecnica.py`): cada barra del SIP se cruza con Infotécnica (por id, por nombre o manual) para obtener lat/lon.
3. **Transformar** (`transform/`, dbt + DuckDB): capas raw → limpio → modelo, con 53 tests. dbt construye en una base temporal y **solo se publica si pasa**.
4. **Proyectar** (`nodos/proyeccion.py`, scikit-learn): proyección propia de la demanda y backtest contra el pronóstico del CEN (ver [Proyección propia](#proyección-propia-de-demanda)).
5. **Servir** (`nodos/web.py`, FastAPI): sirve la API y el mapa 3D, una app **React** (`frontend/`, deck.gl + MapLibre) que pide los datos a la API y se actualiza sola cuando hay datos nuevos.

La app ejecuta los pasos 1–4 **al arrancar y luego cada 6 horas**.

### El mapa

- **Agujas por subestación**: la altura es la energía de la hora (MWh) y el color, el costo marginal (USD/MWh). Al mediodía casi todo queda en 0 USD/MWh por el excedente solar.
- **Demanda real**, **pronóstico** del CEN o **mi proyección**, con control de hora (▶ reproduce las 24 h) y la fecha de cada dato con su atraso («hace 55 días»).
- **Mapas base**: claro, oscuro, calles (CARTO), satélite (Esri) o mínimo (solo contornos, sin servicios externos). Botones para volar al norte, centro, Santiago o sur.
- **¿Le ganamos al CEN?**: tabla y gráfico del backtest (error por anticipación y método).
- Se gira e inclina con clic derecho (o dos dedos); clic en una aguja para acercarse.

## Despliegue con Docker

```powershell
copy .env.example .env
```

Edita `.env` y pega tu `CEN_SIP_USER_KEY` (se obtiene en el [portal del desarrollador](https://portal.api.coordinador.cl), plan **Información Pública (SIP) → Plan Consulta de Datos**). Luego:

```powershell
docker compose up -d --build
```

En Windows necesitas Docker Desktop con WSL2: si el instalador pide la «Plataforma de máquina virtual», elige *All-users installation* o ejecuta `wsl --install` como administrador y reinicia. Construir la imagen la primera vez toma unos 2–3 minutos.

Abre http://localhost:8000. El avance se ve con `docker compose logs -f`. La primera vez, a los **~30 segundos** aparece una **vista rápida** con el pronóstico del CEN (hoy y mañana) mientras se descarga el resto; a los **~10 minutos** el mapa cambia solo a la demanda real con precios. Esa primera carga es una **muestra** (el último día completo de demanda real con sus precios, más 1 día reciente de costo marginal y 3 de demanda neta y pronóstico). Las coordenadas de las subestaciones vienen incluidas en `semilla/`, así que no hay que bajar las ~800 fichas de Infotécnica.

¿Quieres más historia? Usa el botón **«Más datos»** del mapa (1 semana ≈ 35 min, 2 semanas ≈ 1 h, 1 mes ≈ 2,5 h de descarga; la API del CEN tarda 4–5 s por página). La elección queda guardada en el volumen y se mantiene en las actualizaciones siguientes; lo ya descargado no se vuelve a pedir. La historia queda **continua**: cuando el CEN publica un mes nuevo, también se rellena el hueco entre lo que ya tenías y la ventana nueva (hasta 62 días por actualización). Mientras descarga, el panel muestra una barra con el día en curso («día 9 de 14»). Si el mapa queda público, pon `NODOS_PERMITIR_AMPLIAR=0` para que nadie más pueda disparar descargas.

- **Datos persistentes**: el volumen `nodos-data` (`/app/data`) guarda la caché, la base DuckDB y el estado. Sobrevive a reinicios y a nuevas versiones de la imagen.
- **La clave nunca entra en la imagen**: llega por variable de entorno (`env_file: .env`). `.env` está en `.gitignore` y `.dockerignore`.
- **GitHub Actions** (`.github/workflows/docker.yml`): en cada push construye la imagen y comprueba que la app y dbt cargan; en `main` la publica en `ghcr.io/<usuario>/<repo>`.

Para usar la imagen publicada en un servidor, cambia `build: .` por `image: ghcr.io/<usuario>/<repo>:latest` en `docker-compose.yml`.

### Por qué tarda: límites de la API del Coordinador

- La API pública (SIP) entrega como máximo **10.000 filas por consulta** y responde en unos **4–5 s** cada una (páginas de 20.000 devuelven 502).
- Un día de **demanda real** son ~400.000 registros (≈41 consultas); uno de **costo marginal**, ~160.000 (un precio cada 15 min en ~1.650 barras, ≈16 consultas).
- Se esperan 2 s entre consultas para no saturarla (`CEN_SIP_MIN_INTERVAL`); ante 429 o 502/504 se reintenta con pausas, y una descarga que falla no detiene el ciclo.
- La **demanda real** se publica por mes completo, con **1–2 meses de desfase**; el costo marginal con ~1 semana. Por eso el mapa no muestra el día de hoy (el pronóstico sí: ayer, hoy y mañana).
- La API no trae el id del medidor: filas idénticas pueden ser medidores distintos, así que no se deduplican.

Mientras no hay datos, el mapa muestra el paso en curso («Paso 4 de 7 · descargando demanda real · 29 sep · página 12/41») y este mismo resumen.

### Configuración (variables de entorno)

| Variable | Por defecto | Qué hace |
|---|---|---|
| `CEN_SIP_USER_KEY` | — | Clave de la API SIP (obligatoria) |
| `NODOS_ACTUALIZAR_CADA_HORAS` | `6` | Cada cuánto se actualiza; `0` = solo al arrancar |
| `NODOS_DIAS_PRONOSTICO` | `3` | Días de pronóstico (ayer, hoy, mañana); se vuelven a pedir porque el CEN los reemite |
| `NODOS_DIAS_DEMANDA_NETA` | `3` | Últimos días publicados de demanda neta |
| `NODOS_DIAS_CMG` | `1` | Últimos días publicados de costo marginal (~1 semana de desfase) |
| `NODOS_DIAS_DEMANDA` | `1` | Últimos días completos de demanda real (~7 semanas de desfase; ~41 peticiones por día) |
| `NODOS_PERMITIR_AMPLIAR` | `1` | `0` = oculta «Más datos» y desactiva `POST /api/ampliar` |
| `NODOS_SIN_ACTUALIZAR` | `0` | `1` = solo servir lo que ya hay en el volumen |
| `CEN_SIP_MIN_INTERVAL` | `2.0` | Segundos entre peticiones a la API SIP |

Los días ya descargados no se vuelven a pedir, así que la historia se acumula en el volumen con el tiempo.

### API

| Ruta | Devuelve |
|---|---|
| `GET /` | El mapa 3D (app React compilada en `frontend/dist`; deck.gl + MapLibre) |
| `GET /api/estado` | Última actualización, paso en curso, error, tests de dbt y ventana de días |
| `POST /api/ampliar` | Pide más historia: `{"dias": 7 \| 14 \| 30}`; adelanta la siguiente actualización |
| `GET /api/dias` | Días disponibles de demanda, costo marginal y pronóstico |
| `GET /api/mapa?dia=AAAA-MM-DD` | Subestaciones con demanda y costo marginal por hora + totales del sistema |
| `GET /api/pronostico?dia=AAAA-MM-DD` | Pronóstico del CEN por subestación y hora |
| `GET /api/proyeccion?dia=AAAA-MM-DD` | Mi proyección por subestación y hora, con el pronóstico del CEN y el error esperado |
| `GET /api/backtest` | Error (MAPE) por anticipación y método, y la serie horaria a 1 día |
| `GET /api/base` | Contornos de Chile y vecinos (GeoJSON), para el mapa base «Mínimo» |
| `GET /api/docs` | Documentación interactiva de la API |

## Desarrollo local (sin Docker)

```powershell
python -m venv .venv
```
```powershell
.venv\Scripts\python -m pip install -r requirements.txt -r requirements-web.txt
```
```powershell
python -m venv .venv-dbt
```
```powershell
.venv-dbt\Scripts\python -m pip install -r requirements-dbt.txt
```

Con la clave en `.env`:

```powershell
.venv\Scripts\python -m nodos servir
```

Comandos sueltos:

| Comando | Qué hace |
|---|---|
| `python -m nodos servir [--sin-actualizar]` | App web en http://127.0.0.1:8000 |
| `python -m nodos actualizar [--sin-descargar]` | Un ciclo completo: descargar → geo → dbt build → publicar |
| `python -m nodos descargar <endpoint…> --desde AAAA-MM-DD --hasta AAAA-MM-DD` | Bajar un rango a la caché (p. ej. historia) |
| `python -m nodos geo` | Recalcular coordenadas de las barras |
| `python -m nodos dbt <comando>` | Pasar un comando a dbt (`build`, `test`, `docs generate`…) |
| `python -m nodos proyectar` | Proyección propia + backtest sobre la base actual (imprime la tabla de errores) |
| `python -m nodos semilla` | Regenerar `semilla/` con las fichas de Infotécnica ya descargadas |
| `python -m nodos estado` | Qué hay en la caché |
| `python -m nodos endpoints` | Endpoints disponibles |

Endpoints del SIP: `pronostico`, `pronostico-mediano`, `demanda-neta`, `demanda-real`, `cmg-real`, `cmg-online`, `ens`, `potencia-transitada`.

### El mapa en React (`frontend/`)

El mapa es una app React 19 en JavaScript, compilada con Vite. FastAPI sirve el resultado (`frontend/dist`); en Docker se compila en una etapa aparte con Node, que no queda en la imagen final.

```powershell
cd frontend
```
```powershell
npm install
```
```powershell
npm run dev
```

`npm run dev` abre http://localhost:5173 con recarga en caliente y reenvía `/api` a FastAPI en el puerto 8001 (`python -m nodos servir --port 8001 --sin-actualizar`; otro destino con `NODOS_API`). `npm run build` deja la versión final en `frontend/dist`.

| Pieza | Qué hace |
|---|---|
| `App.jsx` | Componente raíz: estado compartido con `useReducer` (modo, día, hora, subestación elegida) y valores derivados con `useMemo` (modo efectivo, día por defecto, escalas de color y altura) |
| `estado.js` | El reducer y sus acciones, como funciones puras (fáciles de testear) |
| `hooks/useApi.js` | `fetch` con estados de carga y error; cancela el pedido anterior con `AbortController` al cambiar de día |
| `hooks/useEstadoServidor.js` | Consulta `/api/estado` más seguido mientras descarga; cuando cambia la versión de los datos, los demás pedidos se repiten solos |
| `hooks/useTema.js` | Tema claro/oscuro (`matchMedia`) y paleta tomada de las variables CSS |
| `componentes/Mapa.jsx` | MapLibre con `react-map-gl` y las capas de deck.gl dibujadas dentro del mapa |
| `componentes/` | Controles (`Pestanas`, `SelectorDia`, `ControlHora`, `Kpis`, `Leyenda`, `Tooltip`), diálogos (`MasDatos`, `Backtest` con `GraficoBacktest` en SVG) y la pantalla de espera del primer arranque |

## Datos

| Alias | Qué es | Hasta dónde llega |
|---|---|---|
| `pronostico` | Pronóstico horario de demanda por barra (MWh) | mañana |
| `demanda-neta` | Demanda neta horaria del sistema | hoy (parcial) |
| `cmg-real` | Costo marginal real por barra cada 15 min | ~1 semana atrás |
| `demanda-real` | Retiros por barra, suministrador y cliente | 1–2 meses atrás (se publica por mes) |

Comportamiento observado de la API SIP:

- La clave va como parámetro `user_key`. Páginas de hasta 10 000 filas (con 20 000 responde 502; el cliente baja el tamaño solo). Responde 429 si se consulta muy seguido (el cliente espera y reintenta).
- La numeración de páginas **no es coherente**: `cmg-real` y `demanda-real` empiezan en `page=0`; `pronostico` y `demanda-neta` en `page=1`. El cliente lo detecta.
- Un día de `demanda-real` son ~400 000 filas; de `cmg-real`, ~158 000.
- Los días descargados antes de estar completos quedan **provisionales** y se vuelven a pedir (margen por endpoint en `nodos/endpoints.py`).

## Coordenadas de los nodos

La API SIP no trae coordenadas. Se obtienen de **Infotécnica** (`api-infotecnica.coordinador.cl/v1`, pública):

1. El `id_info` de `cmg-real` y el `id_barra_info` del pronóstico son el id de barra de Infotécnica (cruce exacto; si un código cambió de id, se usa el más reciente).
2. Cada barra pertenece a una subestación, cuya ficha técnica trae Coordenada Este/Norte (UTM) y Huso → lat/lon (WGS84).
3. El código de barra (`LASARANAS_____110`) es el mismo en `cmg-real` y `demanda-real`, así que la demanda hereda la ubicación.
4. **Respaldo por nombre** para códigos sin id: 14 letras del nombre + 3 de tensión, con abreviaturas (`A.JAHUEL` → Alto Jahuel). Conservador: descarta lo ambiguo.
5. **Manual**: `ubicaciones_manuales.csv` (`barra,lat,lon,fuente`). Las pendientes, ordenadas por energía, quedan en `data/ref/barras_sin_ubicar.csv`.

Cobertura actual: **94% de la energía demandada**. Faltan sobre todo grandes consumos mineros (Pallata, Esperanza, Enlace, Cahuiza…).

## Transformaciones (dbt + DuckDB)

| Capa | Esquema | Modelos |
|---|---|---|
| raw | (Parquet) | fuentes `sip.*` e `infotecnica.*` |
| limpio | `limpio` (vistas) | `stg_demanda_real`, `stg_cmg_real`, `stg_pronostico`, `stg_demanda_neta`, `stg_infotecnica_barras`, `stg_infotecnica_subestaciones`, `stg_nodos_geo`, `stg_coordenadas_subestaciones` |
| modelo | `modelo` (tablas) | `dim_barra`, `dim_subestacion`, `fct_demanda_horaria`, `fct_cmg_horario`, `fct_pronostico_horario`, `fct_sistema_horario`, `mart_subestacion_horaria` |

Tests:

- Claves: `not_null`, `unique`, combinaciones únicas (barra × hora, subestación × hora). Relaciones entre hechos y dimensiones.
- **Horas completas**: 24 h por día (demanda y costo marginal), 24 h por barra pronosticada.
- **Cortes de descarga**: error si en un día más del 10% de las barras no tiene sus 96 intervalos de costo marginal (aviso por barra).
- **Cobertura de ubicación ≥ 90%** de la energía por día (`--vars "{cobertura_minima: 0.95}"` para cambiarla).
- Rangos (costo marginal 0–2000 USD/MWh, coordenadas dentro de Chile, demanda del sistema > 0), valores aceptados y `fila_en_su_dia` (ningún día contado dos veces).

Decisiones:

- `stg_demanda_real` no quita filas repetidas: un cliente puede tener varios medidores en la misma barra y la API no trae su id.
- Hay retiros con signo positivo (inyecciones o correcciones): el test de demanda > 0 se aplica al sistema, no a cada barra.
- El cruce de coordenadas por nombre queda en Python y entra a dbt como `infotecnica.nodos_geo`.

## Proyección propia de demanda

`nodos/proyeccion.py` proyecta la **demanda total del sistema hora a hora** y la reparte entre subestaciones según cuánto pesó cada una en las últimas 4 semanas (mismo tipo de día y hora). No se compara subestación a subestación con el CEN porque su pronóstico usa otras barras (139 nodos agregados, no las ~540 de la demanda real); la comparación justa es a nivel sistema.

| Método | Qué hace |
|--------|----------|
| Semana anterior | La misma hora del último día equivalente (mismo día de la semana; los feriados de Chile cuentan como domingo). La vara mínima. |
| Perfil de 4 semanas | Promedio de los últimos 4 días equivalentes. |
| **Mi modelo** | `HistGradientBoostingRegressor` que corrige esos perfiles con hora, tipo de día, feriado, tendencia reciente y anticipación. Todo va relativo al nivel de la última semana, así un mismo modelo sirve en invierno y en verano. |
| CEN ajustado | El pronóstico del CEN escalado por la razón real/CEN de los 28 días previos: el CEN suma ~5 % más energía que la demanda real publicada porque cubre otras barras. |

**Backtest walk-forward**: cada día se proyecta solo con lo que se sabía antes, y el modelo se reentrena cada 7 días. Como la demanda real llega con 1–2 meses de atraso, se mide a varias anticipaciones. Resultado con 76 días de historia (julio–septiembre 2026), error medio por hora (MAPE):

| Anticipación | Mi modelo | Perfil | Semana anterior | CEN ajustado | CEN tal cual |
|---|---|---|---|---|---|
| 1 día (57 días) | 3,30 % | 3,45 % | 3,48 % | **3,28 %** | 5,39 % |
| 7 días (56) | 3,54 % | 3,60 % | **3,46 %** | 3,54 % | 5,47 % |
| 28 días (45) | 3,82 % | 5,69 % | 4,51 % | **3,67 %** | 5,24 % |
| 56 días (17) | 4,59 % | 8,41 % | 6,53 % | **3,82 %** | 5,30 % |

Lectura honesta: a 1 día el modelo **empata con el CEN ajustado** y le gana claramente al CEN sin ajustar, pero esa ventaja es casi toda la diferencia de alcance, no mérito del modelo. Con más anticipación el modelo se degrada menos que los perfiles simples, pero el CEN, que pronostica con datos de ayer, sigue mejor. Tres meses de historia no alcanzan para aprender la estacionalidad anual (invierno → verano), y en producción la proyección de hoy se hace con datos de hace ~2 meses. Para no sobreajustar al backtest, los hiperparámetros no se ajustaron mirando estos resultados (se probaron tres configuraciones y dan lo mismo).

Con menos de 14 días completos de demanda real no se proyecta (el mapa lo avisa); con más historia («Más datos») el backtest es más confiable.

## Tests

- **Python** (`tests/`, pytest): proyección (feriados, días incompletos, backtest sin fugas de información, reparto por subestación), paginación 0/1 y errores 502 contra una API simulada, búsqueda binaria del último día, relleno de huecos, UTM → lat/lon, cruce de barras por nombre, la API web y la limpieza de variables con CRLF. No llaman a la API real.
- **Mapa** (`frontend/src/pruebas/`, Vitest + Testing Library): reducer y día por defecto, colores y escalas de las agujas, `useApi` con `fetch` simulado (carga, error 503, cancelación al cambiar de día), componentes (pestañas deshabilitadas, KPIs por modo, veredicto y mejor celda del backtest, pedido de «Más datos» por POST).
- **Datos** (dbt, 53 tests): en GitHub Actions corren sobre `tests/datos_ejemplo/`, un recorte de ~120 KB de datos reales (8 barras, 2 días) que no necesita la clave. Se regenera con `python tests/generar_datos_ejemplo.py`.
- GitHub Actions corre los tres en cada push (y compila el mapa) y solo construye y publica la imagen si pasan.

```powershell
.venv\Scripts\python -m pip install -r requirements-dev.txt
```
```powershell
.venv\Scripts\python -m pytest -q
```
```powershell
npm --prefix frontend test
```

## Estructura

```
nodos/          paquete Python (descarga, geo, actualizar, proyección, servicio, web, CLI)
transform/      proyecto dbt (modelos, tests, profiles.yml)
frontend/       el mapa 3D en React + Vite (deck.gl 9.4 + MapLibre 5; mapas base CARTO, Esri o Natural Earth)
semilla/        coordenadas de las subestaciones (python -m nodos semilla), para un primer arranque rápido
tests/          pytest y datos de ejemplo para dbt (tests/datos_ejemplo)
data/           caché, base DuckDB y estado (volumen en Docker; no se versiona)
```
