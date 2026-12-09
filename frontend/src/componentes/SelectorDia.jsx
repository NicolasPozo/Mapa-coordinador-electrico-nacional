import { fechaOpcion } from '../formato.js';

export default function SelectorDia({ dias, valor, onCambio }) {
  return (
    <select aria-label="Día" value={valor ?? ''} disabled={!dias.length} onChange={(e) => onCambio(e.target.value)}>
      {dias.map((d) => (
        <option key={d.dia} value={d.dia}>
          {fechaOpcion(d.dia)}
          {d.con_precio === false ? ' (sin precio)' : ''}
        </option>
      ))}
    </select>
  );
}
