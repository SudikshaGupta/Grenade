import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  if (mode === 'production') {
    const apiBase = env.VITE_API_BASE_URL?.trim();
    let apiUrl: URL | undefined;
    try {
      if (apiBase) apiUrl = new URL(apiBase);
    } catch {
      // Report a single actionable configuration error below.
    }
    if (!apiUrl || apiUrl.protocol !== 'https:' || /^(localhost|127(?:\.\d{1,3}){3}|\[?::1\]?)$/i.test(apiUrl.hostname) || apiUrl.hostname.endsWith('.local')) {
      throw new Error('Set VITE_API_BASE_URL to the public HTTPS URL of the deployed GRENADE API before building for production.');
    }
  }

  return {
    plugins: [react()],
    server: { proxy: { '/api': 'http://localhost:4000' } },
  };
});
