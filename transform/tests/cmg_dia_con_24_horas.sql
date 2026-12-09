-- Un día con costo marginal no puede llegar a medias: error si le faltan más de 3 horas a
-- nivel de sistema (señal de un día publicado por partes o de una descarga cortada).
-- Huecos de 1-3 horas en el dato definitivo del CEN no bloquean la publicación (no se
-- arreglan volviendo a descargar): el 30-oct-2026 faltó la hora 5 y el 31-oct la hora 23.
-- Esas horas quedan sin precio en el mapa y como aviso en cmg_barra_con_96_intervalos.
-- Se excluye el día más reciente: el CEN lo publica por partes y queda como provisional,
-- así que se vuelve a descargar en los ciclos siguientes.
select dia, count(distinct hora) as horas
from {{ ref('fct_cmg_horario') }}
where dia < (select max(dia) from {{ ref('fct_cmg_horario') }})
group by dia
having count(distinct hora) < 21
