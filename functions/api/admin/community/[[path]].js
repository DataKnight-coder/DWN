import { handleCommunityAdmin } from '../../../../server/communityAdmin.mjs';
export function onRequest(context) { return handleCommunityAdmin(context, context.params.path || []); }
