// Preparación de los tests: matchers de jest-dom (toBeInTheDocument, toBeDisabled…) y
// lo que jsdom no trae (matchMedia). Después de cada test se limpia el DOM y los mocks.
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

if (!window.matchMedia) {
  window.matchMedia = (q) => ({
    matches: false,
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
