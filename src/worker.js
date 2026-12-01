// Cloudflare Worker entry: /api/* goes to the backend, everything else is the website files in /public
import { handle } from './api.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return handle(request, env, url.pathname.slice(5).replace(/\/+$/, ''));
    return env.ASSETS.fetch(request);
  },
};
