-- Error si en un día a más del 10% de las barras les faltan más de 3 horas (12 de los 96
-- intervalos de 15 minutos): es un día cortado o publicado a medias (p. ej. el 26 de
-- noviembre de 2026 llegó con 60 de 96) y no debe publicarse como si estuviera completo.
-- Huecos menores de la fuente no bloquean: el 30 y 31 de octubre de 2026 el CEN publicó
-- 87-90 intervalos por barra (la API devuelve esas filas y nada más); quedan como aviso en
-- cmg_barra_con_96_intervalos.
-- Se excluye el día más reciente, que el CEN publica por partes y se vuelve a descargar después.
-- Si es un corte de la descarga: python -m nodos descargar cmg-real --desde <dia> --hasta <dia> --refrescar
with por_barra as (
    select barra, cast(fecha_hora as date) as dia, count(*) as intervalos
    from {{ ref('stg_cmg_real') }}
    group by barra, cast(fecha_hora as date)
)

select
    dia,
    count(*)                                     as barras,
    count(*) filter (where intervalos < 84)      as incompletas,
    min(intervalos)                              as minimo
from por_barra
where dia < (select max(dia) from por_barra)
group by dia
having count(*) filter (where intervalos < 84) > 0.10 * count(*)
