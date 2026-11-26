import { handleApi } from '../../../src/worker.js';

export function onRequest({ request, env }) {
  return handleApi(request, env);
}
