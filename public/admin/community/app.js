const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function api(path, options={}) {
  const response=await fetch(`/api/admin/community/${path}`,{credentials:'same-origin',...options});
  const data=await response.json().catch(()=>({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}
const send=(path,method,body)=>api(path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const status=message=>$('status').textContent=message;
const LABELS={users:'Members',messages:'Messages',premium:'DWN members',openReports:'Open reports',joined:'Joined',upgradeClicks:'Upgrade clicks'};
const pill=(text,kind)=>`<span class="pill ${kind}">${esc(text)}</span>`;
const day=v=>{if(!v)return '—';const d=new Date(v);return Number.isFinite(d.getTime())?d.toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}):esc(v);};
async function load() {
  const [overview,members,channels,reports,content,audit]=await Promise.all([
    api('overview'),api(`members?q=${encodeURIComponent($('member-search').value)}`),api('channels'),
    api('reports'),api('content'),api('audit')]);
  $('overview').innerHTML=Object.entries(overview).map(([key,value])=>`<div class="card"><strong>${esc(value)}</strong><p>${esc(LABELS[key]||key)}</p></div>`).join('');
  $('members').innerHTML=members.members.map(m=>`<article class="card"><div class="person"><span class="initial">${esc((m.display_name||'?')[0].toUpperCase())}</span><span><strong>${esc(m.display_name)}</strong><small>${esc(m.email)}</small></span></div><p class="pills">${m.role==='admin'?pill('Admin','ok'):''}${pill(m.status==='active'?'Active':'Suspended',m.status==='active'?'off':'suspended')}${m.premium_until?pill('DWN member until '+day(m.premium_until),'nurture'):pill('Free','off')}${m.verified_at?'':pill('Unverified','open')}</p><div class="row"><button data-role="${esc(m.id)}" data-next="${m.role==='admin'?'member':'admin'}">${m.role==='admin'?'Remove admin':'Make admin'}</button><button data-suspend="${esc(m.id)}" data-state="${m.status==='active'?'suspended':'active'}">${m.status==='active'?'Suspend':'Restore'}</button><button data-detail="${esc(m.id)}">Memberships</button></div><div id="detail-${esc(m.id)}"></div></article>`).join('')||'<p class="muted">No members found.</p>';
  $('channels').innerHTML=channels.channels.map(c=>`<article class="card"><strong>${esc(c.name)}</strong><p class="pills">${pill(c.tier==='premium'?'DWN members':'Free',c.tier==='premium'?'nurture':'ok')}${c.is_archived?pill('Archived','off'):''}</p><p>${esc(c.description)}</p><button data-channel="${esc(c.id)}" data-name="${esc(c.name)}" data-description="${esc(c.description)}" data-tier="${esc(c.tier)}" data-position="${esc(c.position)}" data-archived="${c.is_archived}">Edit</button></article>`).join('');
  $('content-channel').innerHTML='<option value="">All members</option>'+channels.channels.map(c=>`<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.tier)})</option>`).join('');
  $('reports').innerHTML=reports.reports.map(r=>`<article class="card"><strong>${esc(r.status)}</strong> · ${esc(r.created_at)}<p>${esc(r.reason)}</p><p>Message: ${esc(r.body)}</p>${r.status==='open'?`<button data-report="${esc(r.id)}" data-hide="1">Hide message and resolve</button> <button data-report="${esc(r.id)}" data-hide="0">Dismiss</button>`:''}</article>`).join('')||'<p class="muted">No reports. Flagged messages appear here.</p>';
  $('content').innerHTML=content.content.map(c=>`<article class="card"><strong>${esc(c.title)}</strong> · ${esc(c.kind)} · ${esc(c.status)}<p>${esc(c.body)}</p></article>`).join('')||'<p class="muted">Nothing published yet.</p>';
  $('audit').innerHTML=audit.audit.map(a=>`<p>${esc(a.created_at)} · ${esc(a.actor)} · ${esc(a.action)} · ${esc(a.target_type)} ${esc(a.target_id)}</p>`).join('')||'<p class="muted">No admin actions yet.</p>';
}
document.addEventListener('click',async event=>{
  const button=event.target.closest('button[data-suspend],button[data-detail],button[data-report],button[data-channel],button[data-role]');
  if(!button)return;
  try {
    if(button.dataset.role) { if(!confirm(button.dataset.next==='admin'?'Make this member a community admin? They will see and answer private admin messages.':'Remove admin rights from this member?'))return;
      await send(`members/${button.dataset.role}`,'PATCH',{role:button.dataset.next});status('Admin rights updated.');await load(); }
    if(button.dataset.suspend) { await send(`members/${button.dataset.suspend}`,'PATCH',{status:button.dataset.state});status('Member status updated.');await load(); }
    if(button.dataset.detail) {
      const data=await api(`members/${button.dataset.detail}`);
      $(`detail-${button.dataset.detail}`).innerHTML=data.memberships.map(m=>`<p>${esc(m.payment_reference)} · ${esc(m.status)} · expires ${esc(m.expires_at)} ${m.status==='active'?`<button data-revoke="${esc(m.id)}">Revoke</button>`:''}</p>`).join('')||'<p>No premium records.</p>';
    }
    if(button.dataset.report) { await send(`reports/${button.dataset.report}`,'PATCH',{status:button.dataset.hide==='1'?'resolved':'dismissed',hideMessage:button.dataset.hide==='1'});status('Report reviewed.');await load(); }
    if(button.dataset.channel) {
      const name=prompt('Channel name',button.dataset.name);if(name===null)return;
      const description=prompt('Description',button.dataset.description);if(description===null)return;
      const tier=prompt('Tier: free or premium',button.dataset.tier);if(tier===null)return;
      const archived=confirm('Archive this channel? Cancel keeps it active.');
      await send(`channels/${button.dataset.channel}`,'PATCH',{name,description,tier,position:Number(button.dataset.position),archived});status('Channel updated.');await load();
    }
  } catch(error){status(error.message);}
});
document.addEventListener('click',async event=>{const b=event.target.closest('button[data-revoke]');if(!b)return;
  if(!confirm('Revoke this premium entitlement?'))return;
  try{await send(`memberships/${b.dataset.revoke}`,'PATCH',{status:'revoked'});status('Entitlement revoked.');await load();}catch(error){status(error.message);}
});
for(const [formId,path] of [['membership-form','memberships'],['channel-form','channels'],['content-form','content']]) {
  $(formId).addEventListener('submit',async event=>{event.preventDefault();const form=event.currentTarget;
    const body=Object.fromEntries(new FormData(form).entries());
    if(path==='memberships'){body.periodMonths=Number(body.periodMonths);if(body.startsAt)body.startsAt=new Date(body.startsAt).toISOString();}
    if(path==='content')body.publish=!!body.publish;
    try{await send(path,'POST',body);status('Saved.');form.reset();await load();}catch(error){status(error.message);}
  });
}
let timer;$('member-search').addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>load().catch(e=>status(e.message)),300);});
load().catch(e=>status(`${e.message} Check Cloudflare Access and the community migration.`));
