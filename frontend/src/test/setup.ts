import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';
import { session } from '../api/session';
// The app loads these two parts on demand. Loading them here keeps slow computers from failing a test.
import '../components/VolumeChart';
import '../pages/dashboard';

configure({ asyncUtilTimeout: 5_000 });


beforeEach(() => {
  document.cookie = 'XSRF-TOKEN=csrf-value';
});

afterEach(() => {
  cleanup();
  session.reset();
  sessionStorage.clear();
  localStorage.clear();
});
