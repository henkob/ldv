export function initAdminPhotos({supabase, el, say, getPeople, renderPeople}) {
  const avatarFallback=p=>{const initials=((p.first_name||'?').slice(0,1)+(p.last_name||'').slice(0,1)).toUpperCase();return 'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" rx="60" fill="#dce7f6"/><text x="60" y="75" font-size="43" font-family="Arial" font-weight="bold" text-anchor="middle" fill="#35568c">'+initials+'</text></svg>')};
  // Begränsa parallella bildhämtningar och återanvänd signerade länkar under sessionen.
  // Bildhämtning: max fem parallella jobb, återanvänd länkar och undvik upprepade 404-anrop.
  const avatarQueue=[];let avatarActive=0;const avatarLimit=5;
  const avatarUrlCache=new Map();
  const avatarPending=new Map();
  function scheduleAvatar(task){
   return new Promise((resolve,reject)=>{avatarQueue.push({task,resolve,reject});drainAvatarQueue()});
  }
  function drainAvatarQueue(){
   while(avatarActive<avatarLimit&&avatarQueue.length){
    const job=avatarQueue.shift();avatarActive++;
    Promise.resolve().then(job.task).then(job.resolve,job.reject).finally(()=>{avatarActive--;drainAvatarQueue()});
   }
  }
  const avatarPause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function resolveAvatarUrl(id){
   const cached=avatarUrlCache.get(id);
   if(cached&&cached.expires>Date.now())return cached.url;
   if(avatarPending.has(id))return avatarPending.get(id);
   const pending=scheduleAvatar(async()=>{
    const storage=supabase.storage.from('ldv-avatars');
    let transientFailure=false;
    for(const path of [id+'/avatar',id+'/avatar-full']){
     for(let attempt=0;attempt<2;attempt++){
      try{
       const {data,error}=await storage.createSignedUrl(path,3600);
       if(error){
        const status=Number(error.statusCode||error.status||0);
        const missing=status===404||error.code==='NoSuchKey'||error.error==='not_found';
        if(missing)break;
        transientFailure=true;
        if(attempt===0){await avatarPause(400);continue}
        break;
       }
       if(!data?.signedUrl)break;
       const loaded=await new Promise(resolve=>{
        const test=new Image();test.onload=()=>resolve(true);test.onerror=()=>resolve(false);test.src=data.signedUrl;
       });
       if(loaded){
        avatarUrlCache.set(id,{url:data.signedUrl,expires:Date.now()+50*60*1000});
        return data.signedUrl;
       }
       transientFailure=true;
      }catch(error){transientFailure=true;console.warn('Tillfälligt fel vid profilbild',id,error)}
      if(attempt===0)await avatarPause(400);
     }
    }
    if(!transientFailure)avatarUrlCache.set(id,{url:null,expires:Date.now()+10*60*1000});
    return null;
   });
   avatarPending.set(id,pending);
   try{return await pending}finally{avatarPending.delete(id)}
  }
  async function loadAvatar(id,img){
   const fallback=img.src;
   await Promise.resolve();
   if(!img.isConnected)return;
   const url=await resolveAvatarUrl(id);
   if(img.isConnected)img.src=url||fallback;
  }
  function setAdminPhotoMode(editing){
   el('admin-photo-editor').hidden=!editing;
   el('admin-photo-edit-actions').hidden=!editing;
   el('admin-photo-pick').hidden=editing;
   el('admin-photo-current').hidden=editing;
   el('admin-photo-intro').hidden=editing;
   el('admin-photo-default-actions').hidden=editing;
   el('avatar-upload').hidden=!editing;
  }
  el('admin-photo-edit-cancel').onclick=()=>{adminPhotoRequest++;setAdminPhotoMode(false);adminPhotoImage=null;adminPhotoFile=null;el('avatar-file').value='';adminPhotoStatus('');};
  const adminPhotoEditor=el('admin-photo-editor'),adminPhotoCanvas=el('admin-photo-canvas'),adminPhotoZoom=el('admin-photo-zoom');let adminPhotoImage=null,adminPhotoFile=null,adminPhotoURL=null,adminPhotoScale=1,adminPhotoX=0,adminPhotoY=0,adminPhotoRequest=0;const adminPhotoDialog=el('admin-photo-dialog');function adminPhotoStatus(message){el('admin-photo-status').textContent=message}function closeAdminPhoto(){adminPhotoRequest++;adminPhotoDialog.close();setAdminPhotoMode(false);el('avatar-file').value='';adminPhotoImage=null;adminPhotoFile=null;if(adminPhotoURL){URL.revokeObjectURL(adminPhotoURL);adminPhotoURL=null}}el('admin-photo-close').onclick=closeAdminPhoto;el('admin-photo-cancel').onclick=closeAdminPhoto;adminPhotoDialog.addEventListener('cancel',e=>{e.preventDefault();closeAdminPhoto()});el('admin-photo-open').onclick=()=>{if(!el('profile-id').value)return;adminPhotoStatus('');el('avatar-file').value='';setAdminPhotoMode(false);adminPhotoImage=null;adminPhotoFile=null;el('admin-photo-current').src=el('profile-avatar').src;adminPhotoDialog.showModal()};
  function drawAdminPhoto(){if(!adminPhotoImage)return;const ctx=adminPhotoCanvas.getContext('2d'),size=adminPhotoCanvas.width,base=Math.max(size/adminPhotoImage.naturalWidth,size/adminPhotoImage.naturalHeight),w=adminPhotoImage.naturalWidth*base*adminPhotoScale,h=adminPhotoImage.naturalHeight*base*adminPhotoScale;adminPhotoX=Math.max((size-w)/2,Math.min((w-size)/2,adminPhotoX));adminPhotoY=Math.max((size-h)/2,Math.min((h-size)/2,adminPhotoY));ctx.clearRect(0,0,size,size);ctx.drawImage(adminPhotoImage,(size-w)/2+adminPhotoX,(size-h)/2+adminPhotoY,w,h)}
  function openAdminPhoto(src,file=null){const token=++adminPhotoRequest;const img=new Image();img.onload=()=>{if(!adminPhotoDialog.open||token!==adminPhotoRequest)return;adminPhotoImage=img;adminPhotoFile=file;adminPhotoScale=1;adminPhotoX=adminPhotoY=0;adminPhotoZoom.value='1';setAdminPhotoMode(true);drawAdminPhoto()};img.onerror=()=>adminPhotoStatus('Kunde inte läsa bilden.');img.src=src}
  el('avatar-file').addEventListener('change',()=>{adminPhotoRequest++;const file=el('avatar-file').files?.[0];if(!file)return;if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5242880){adminPhotoStatus('Välj JPG, PNG eller WebP under 5 MB.');return}if(adminPhotoURL)URL.revokeObjectURL(adminPhotoURL);adminPhotoURL=URL.createObjectURL(file);openAdminPhoto(adminPhotoURL,file)});
  el('admin-photo-adjust').onclick=async()=>{
   const id=el('profile-id').value;if(!id)return;const token=++adminPhotoRequest;
   adminPhotoStatus('Läser befintlig bild …');
   const storage=supabase.storage.from('ldv-avatars');
   const result=await storage.createSignedUrl(id+'/avatar-full',3600);
   if(!adminPhotoDialog.open||token!==adminPhotoRequest)return;
   if(result.error||!result.data?.signedUrl){adminPhotoStatus('Originalbilden saknas. Välj en ny bild för att kunna ändra utsnitt.');return}
   try{
    const response=await fetch(result.data.signedUrl);
    if(!response.ok)throw new Error('Bilden kunde inte hämtas.');
    const blob=await response.blob();
    if(!adminPhotoDialog.open||token!==adminPhotoRequest)return;
    if(adminPhotoURL)URL.revokeObjectURL(adminPhotoURL);
    adminPhotoURL=URL.createObjectURL(blob);
    openAdminPhoto(adminPhotoURL,null);
    adminPhotoStatus('');
   }catch(error){adminPhotoStatus('Kunde inte läsa originalbilden. Välj en ny bild.')}
  };
  adminPhotoZoom.addEventListener('input',()=>{adminPhotoScale=Number(adminPhotoZoom.value);drawAdminPhoto()});el('admin-photo-reset').onclick=()=>{adminPhotoScale=1;adminPhotoX=adminPhotoY=0;adminPhotoZoom.value='1';drawAdminPhoto()};
  let adminDrag=null;adminPhotoCanvas.addEventListener('pointerdown',e=>{if(!adminPhotoImage)return;adminDrag={x:e.clientX,y:e.clientY,ox:adminPhotoX,oy:adminPhotoY};adminPhotoCanvas.setPointerCapture(e.pointerId)});adminPhotoCanvas.addEventListener('pointermove',e=>{if(!adminDrag)return;const ratio=adminPhotoCanvas.width/adminPhotoCanvas.getBoundingClientRect().width;adminPhotoX=adminDrag.ox+(e.clientX-adminDrag.x)*ratio;adminPhotoY=adminDrag.oy+(e.clientY-adminDrag.y)*ratio;drawAdminPhoto()});for(const event of ['pointerup','pointercancel','lostpointercapture'])adminPhotoCanvas.addEventListener(event,()=>adminDrag=null);
  async function uploadAvatar(){
   const id=el('profile-id').value,file=adminPhotoFile;
   if(!id||!adminPhotoImage){adminPhotoStatus('Välj en ny bild eller justera utsnittet först.');return}
   const btn=el('avatar-upload'),storage=supabase.storage.from('ldv-avatars');btn.disabled=true;
   adminPhotoStatus('Sparar profilbild …');
   try{
    if(file){const original=await storage.upload(id+'/avatar-full',file,{upsert:true,contentType:file.type||'image/jpeg',cacheControl:'60'});if(original.error)throw original.error}
    const blob=await new Promise(resolve=>adminPhotoCanvas.toBlob(resolve,'image/jpeg',.9));
    if(!blob)throw new Error('Kunde inte skapa bildutsnitt.');
    const cropped=await storage.upload(id+'/avatar',blob,{upsert:true,contentType:'image/jpeg',cacheControl:'60'});
    if(cropped.error)throw cropped.error;
    avatarUrlCache.delete(id);
    const {data}=await storage.createSignedUrl(id+'/avatar',3600);
    if(data?.signedUrl)el('profile-avatar').src=data.signedUrl+'&ldv_refresh='+Date.now();
    closeAdminPhoto();say('Profilbilden är sparad.');renderPeople();
   }catch(error){adminPhotoStatus('Kunde inte spara bilden: '+error.message)}
   finally{btn.disabled=false}
  }
  async function removeAvatar(){
   const id=el('profile-id').value;
   if(!id||!confirm('Ta bort profilbilden? Både original och utsnitt raderas.'))return;
   const {error}=await supabase.storage.from('ldv-avatars').remove([id+'/avatar',id+'/avatar-full']);
   if(error){adminPhotoStatus('Kunde inte ta bort bilden: '+error.message);return}
   avatarUrlCache.delete(id);
   const p=getPeople().find(x=>x.id===id);
   el('profile-avatar').src=avatarFallback(p||{});
   closeAdminPhoto();say('Profilbilden borttagen.');renderPeople();
  }
  el('avatar-upload').onclick=uploadAvatar;el('avatar-remove').onclick=removeAvatar;
  function resetProfilePhoto() {
    el('avatar-file').value='';
    adminPhotoEditor.hidden=true;
    el('avatar-upload').hidden=true;
    adminPhotoImage=null;
    adminPhotoFile=null;
  }
  return {avatarFallback, loadAvatar, resetProfilePhoto};
}
