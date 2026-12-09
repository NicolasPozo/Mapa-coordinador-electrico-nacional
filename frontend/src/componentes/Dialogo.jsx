// Ventana modal con el elemento nativo <dialog> (foco, Esc y fondo los maneja el navegador).
// React decide si está abierta con la prop `abierto`; useRef da acceso al elemento real
// para llamar showModal()/close(), que no tienen equivalente declarativo.

import { useEffect, useRef } from 'react';

export default function Dialogo({ abierto, onCerrar, className, etiqueta, children }) {
  const ref = useRef(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    // (El entorno de tests puede no tener showModal: ahí basta con el atributo open.)
    if (abierto && !d.open) typeof d.showModal === 'function' ? d.showModal() : d.setAttribute('open', '');
    if (!abierto && d.open) typeof d.close === 'function' ? d.close() : d.removeAttribute('open');
  }, [abierto]);

  return (
    <dialog
      ref={ref}
      className={className}
      aria-labelledby={etiqueta}
      onClose={onCerrar}
      // Clic en el fondo (fuera de la caja) cierra.
      onClick={(e) => e.target === e.currentTarget && onCerrar()}
    >
      {abierto && children}
    </dialog>
  );
}
