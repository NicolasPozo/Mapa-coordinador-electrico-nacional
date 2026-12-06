-- Cada día con costo marginal debe tener las 24 horas a nivel de sistema.
-- Se excluye el día más reciente: el CEN lo publica por partes y queda como provisional,
-- así que se vuelve a descargar en los ciclos siguientes.
select dia, count(distinct hora) as horas
from {{ ref('fct_cmg_horario') }}
where dia < (select max(dia) from {{ ref('fct_cmg_horario') }})
group by dia
having count(distinct hora) <> 24
