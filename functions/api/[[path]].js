// Used only if the project is deployed with Cloudflare Pages (the Worker setup uses src/worker.js)
import { handle } from '../../src/api.js';

export const onRequest = ({ request, env, params }) => handle(request, env, (params.path || []).join('/'));
