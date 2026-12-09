// Barra de la hora con ▶ para recorrer las 24 horas. El intervalo vive en un useEffect:
// se crea al apretar ▶ y React lo limpia al pausar o al desmontar el componente.

import { useEffect, useState } from 'react';
import { horaTexto } from '../formato.js';

export default function ControlHora({ hora, onCambio, onSiguiente }) {
  const [reproduciendo, setReproduciendo] = useState(false);

  useEffect(() => {
    if (!reproduciendo) return undefined;
    const id = setInterval(onSiguiente, 900);
    return () => clearInterval(id);
  }, [reproduciendo, onSiguiente]);

  return (
    <div className="hora caja">
      <button
        className="btn"
        aria-label={reproduciendo ? 'Pausar' : 'Reproducir las 24 horas'}
        onClick={() => setReproduciendo((r) => !r)}
      >
        {reproduciendo ? '❚❚' : '▶'}
      </button>
      <input
        type="range"
        min="0"
        max="23"
        step="1"
        value={hora}
        aria-label="Hora del día"
        onChange={(e) => {
          setReproduciendo(false);
          onCambio(Number(e.target.value));
        }}
      />
      <output>{horaTexto(hora)}</output>
    </div>
  );
}
