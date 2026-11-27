import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// Unmounts whatever a component test rendered so the next test starts from an empty DOM.
// Only matters for jsdom-environment (component) tests; a no-op cost for everything else.
afterEach(() => {
  cleanup();
});
