import { handleCommunity } from '../../../server/communityApi.mjs';
export function onRequest(context) { return handleCommunity(context, []); }
