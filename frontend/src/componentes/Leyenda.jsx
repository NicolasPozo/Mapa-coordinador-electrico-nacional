import { fmt } from '../formato.js';

export default function Leyenda({ modo, pMax }) {
  return (
    <aside className="leyenda caja">
      {modo === 'pron' && (
        <>
          <div className="t">Pronóstico de demanda</div>
          <div className="ayuda">Altura: energía pronosticada de la hora por subestación (MWh).</div>
        </>
      )}
      {modo === 'proy' && (
        <>
          <div className="t">Mi proyección de demanda</div>
          <div className="ayuda">
            Altura: demanda proyectada de la hora (MWh). Se proyecta el total del sistema y se reparte según cuánto
            pesó cada subestación las últimas 4 semanas.
          </div>
        </>
      )}
      {modo === 'demanda' && (
        <>
          <div className="t">Costo marginal (USD/MWh)</div>
          <div className="rampa" />
          <div className="ejes">
            <span>0</span>
            <span>{fmt(pMax * 0.45)}</span>
            <span>{fmt(pMax)}+</span>
          </div>
          <div className="ayuda">Altura: demanda de la hora por subestación (MWh). Gris: sin precio ese día.</div>
        </>
      )}
      <div className="ayuda">Arrastra con clic derecho (o dos dedos) para girar e inclinar.</div>
    </aside>
  );
}
