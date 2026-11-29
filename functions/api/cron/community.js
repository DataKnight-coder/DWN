import { result,fail } from '../../../server/community.mjs';
import { runCommunityRenewals } from '../../../server/communityRenewal.mjs';
function equal(a,b){if(!a||!b||a.length!==b.length)return false;let difference=0;for(let i=0;i<a.length;i++)difference|=a.charCodeAt(i)^b.charCodeAt(i);return difference===0;}
export async function onRequestPost({request,env}){
  if(!equal(request.headers.get('X-Cron-Secret')||'',env.CRON_SECRET||''))return fail('Not allowed.',403);
  try{return result({ok:true,...await runCommunityRenewals(env)});}catch(error){console.error('Community renewal failed',error?.message);return fail('Run failed.',500);}
}
