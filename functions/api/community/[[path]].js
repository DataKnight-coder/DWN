import { handleCommunity } from '../../../server/communityApi.mjs';
export function onRequest(context) { return handleCommunity(context, context.params.path || []); }
