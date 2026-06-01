import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';
import { session } from '../api/session';


beforeEach(() => {
  document.cookie = 'XSRF-TOKEN=csrf-value';
});

afterEach(() => {
  cleanup();
  session.reset();
  sessionStorage.clear();
  localStorage.clear();
});
