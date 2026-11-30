export function initParticipantAvatars({c}) {
  /* v3.89: batch signed URLs, cache promises and let the browser lazy-load photos. */
  const ldvAvatarUrls=new Map();
  function ldvAvatarUrl(id){
   const key=String(id||'');
   if(!key)return Promise.resolve(null);
   if(ldvAvatarUrls.has(key))return ldvAvatarUrls.get(key);
   const promise=(async()=>{
    const storage=c.storage.from('ldv-avatars');
    for(const path of [key+'/avatar',key+'/avatar-full']){
     try{const {data,error}=await storage.createSignedUrl(path,3600);if(!error&&data?.signedUrl)return data.signedUrl}catch(e){console.warn('Profilbild:',e)}
    }
    return null;
   })();
   ldvAvatarUrls.set(key,promise);
   return promise;
  }
  async function ldvPrepareAvatarUrls(rows){
   const ids=[...new Set(rows.map(p=>String(p.id||'')).filter(Boolean))];
   if(!ids.length)return;
   const storage=c.storage.from('ldv-avatars');
   const pending=ids.filter(id=>!ldvAvatarUrls.has(id));
   if(!pending.length)return;
   const batches=[];
   for(let i=0;i<pending.length;i+=75)batches.push(pending.slice(i,i+75));
   await Promise.all(batches.map(async group=>{
    let resolveBatch;
    const ready=new Promise(resolve=>{resolveBatch=resolve});
    group.forEach(id=>ldvAvatarUrls.set(id,ready.then(map=>map.get(id)||null)));
    try{
     const {data,error}=await storage.createSignedUrls(group.map(id=>id+'/avatar'),3600);
     if(error)throw error;
     const found=new Map();
     (data||[]).forEach((item,i)=>{if(item?.signedUrl)found.set(group[i],item.signedUrl)});
     const missing=group.filter(id=>!found.has(id));
     if(missing.length){
      const result=await storage.createSignedUrls(missing.map(id=>id+'/avatar-full'),3600);
      if(!result.error)(result.data||[]).forEach((item,i)=>{if(item?.signedUrl)found.set(missing[i],item.signedUrl)});
     }
     resolveBatch(found);
    }catch(error){
     console.warn('Batchhämtning av profilbilder misslyckades:',error);
     resolveBatch(new Map());
     group.forEach(id=>ldvAvatarUrls.delete(id));
    }
   }));
  }
  function participantAvatar(person,size){
   const el=document.createElement('div');el.className='participant-avatar';
   if(size)el.classList.add('ldv-avatar-small');
   el.textContent=((person.first_name||'').slice(0,1)+(person.last_name||'').slice(0,1)).toUpperCase()||'?';
   ldvAvatarUrl(person.id).then(url=>{
    if(!url||!el.isConnected)return;
    const img=document.createElement('img');img.alt='';img.loading='lazy';img.decoding='async';img.src=url;
    img.onerror=()=>{if(el.contains(img))img.remove()};
    el.replaceChildren(img);
   }).catch(()=>{});
   return el;
  }
  return {ldvAvatarUrl, ldvPrepareAvatarUrls, participantAvatar};
}
