// Grupo de botones excluyentes (role="tablist"): modo del mapa y mapa base.
// Componente "controlado": no guarda estado propio, recibe `valor` y avisa con `onCambio`.

export default function Pestanas({ etiqueta, opciones, valor, onCambio, className = '' }) {
  return (
    <div className={`modos ${className}`} role="tablist" aria-label={etiqueta}>
      {opciones.map((o) => (
        <button
          key={o.clave}
          role="tab"
          aria-selected={o.clave === valor}
          disabled={o.deshabilitado}
          title={o.titulo || undefined}
          onClick={() => o.clave !== valor && onCambio(o.clave)}
        >
          {o.texto}
        </button>
      ))}
    </div>
  );
}
