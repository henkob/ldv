export function initProfilePhoto({c, getPersonId, refreshMyPhoto, loadHeaderProfilePhoto, setProfileStatus, profileImg}) {
  const photoFileInput=document.getElementById('ldv-myprofile-photo'),photoEditor=document.getElementById('ldv-photo-editor'),photoCanvas=document.getElementById('ldv-photo-preview'),photoZoom=document.getElementById('ldv-photo-zoom');let photoSource=null,photoOffsetX=0,photoOffsetY=0,photoScale=1,photoObjectUrl=null,photoRequestToken=0;
  function drawPhotoCrop(){if(!photoSource)return;const ctx=photoCanvas.getContext('2d'),size=photoCanvas.width,base=Math.max(size/photoSource.naturalWidth,size/photoSource.naturalHeight),w=photoSource.naturalWidth*base*photoScale,h=photoSource.naturalHeight*base*photoScale;photoOffsetX=Math.max(-(w-size)/2,Math.min((w-size)/2,photoOffsetX));photoOffsetY=Math.max(-(h-size)/2,Math.min((h-size)/2,photoOffsetY));ctx.clearRect(0,0,size,size);ctx.drawImage(photoSource,(size-w)/2+photoOffsetX,(size-h)/2+photoOffsetY,w,h)}
  const photoDialog=document.getElementById('ldv-myprofile-photo-dialog'),photoDialogStatus=document.getElementById('ldv-photo-dialog-status');
  const photoCurrent=document.getElementById('ldv-photo-current');
  function setPhotoStatus(message){photoDialogStatus.textContent=message}
  function setMyPhotoMode(editing){
   photoEditor.hidden=!editing;
   document.getElementById('ldv-photo-edit-actions').hidden=!editing;
   document.getElementById('ldv-photo-pick').hidden=editing;
   photoCurrent.hidden=editing||profileImg.hidden;
   document.getElementById('ldv-photo-intro').hidden=editing;
   document.getElementById('ldv-photo-default-actions').hidden=editing;
  }
  function clearMyPhotoSource(){photoRequestToken++;photoFileInput.value='';photoSource=null;if(photoObjectUrl){URL.revokeObjectURL(photoObjectUrl);photoObjectUrl=null}}
  function closePhotoDialog(){clearMyPhotoSource();setMyPhotoMode(false);photoDialog.close()}
  function cancelMyPhotoEdit(){clearMyPhotoSource();setMyPhotoMode(false);setPhotoStatus('')}
  document.getElementById('ldv-myprofile-photo-close').addEventListener('click',closePhotoDialog);
  document.getElementById('ldv-photo-dialog-cancel').addEventListener('click',closePhotoDialog);
  document.getElementById('ldv-photo-edit-cancel').addEventListener('click',cancelMyPhotoEdit);
  photoDialog.addEventListener('cancel',e=>{e.preventDefault();closePhotoDialog()});
  async function editExistingPhoto(){
   if(!getPersonId())return;
   const token=++photoRequestToken;
   setPhotoStatus('Läser befintlig bild …');
   const storage=c.storage.from('ldv-avatars');
   const {data,error}=await storage.createSignedUrl(getPersonId()+'/avatar-full',3600);
   if(!photoDialog.open||token!==photoRequestToken)return;
   if(error||!data?.signedUrl){setPhotoStatus('Originalbilden saknas. Välj en ny bild för att ändra utsnittet.');return}
   try{
    const response=await fetch(data.signedUrl);
    if(!response.ok)throw new Error('Bilden kunde inte hämtas.');
    const blob=await response.blob();
    if(!photoDialog.open||token!==photoRequestToken)return;
    if(photoObjectUrl)URL.revokeObjectURL(photoObjectUrl);
    photoObjectUrl=URL.createObjectURL(blob);
    const img=new Image();
    img.onload=()=>{if(!photoDialog.open||token!==photoRequestToken)return;photoSource=img;photoOffsetX=photoOffsetY=0;photoScale=1;photoZoom.value='1';setMyPhotoMode(true);drawPhotoCrop();setPhotoStatus('')};
    img.onerror=()=>setPhotoStatus('Kunde inte öppna originalbilden. Välj en ny bild.');
    img.src=photoObjectUrl;
   }catch(error){setPhotoStatus('Kunde inte öppna originalbilden. Välj en ny bild.')}
  }
  document.getElementById('ldv-myprofile-change-photo').addEventListener('click',()=>{
   if(!getPersonId()){setProfileStatus('Din profil måste läsas in först.');return}
   clearMyPhotoSource();setMyPhotoMode(false);photoCurrent.src=profileImg.src;setPhotoStatus('');photoDialog.showModal();
  });
  document.getElementById('ldv-photo-adjust').addEventListener('click',editExistingPhoto);
  photoFileInput.addEventListener('change',()=>{photoRequestToken++;const file=photoFileInput.files[0];photoEditor.hidden=true;photoSource=null;if(photoObjectUrl)URL.revokeObjectURL(photoObjectUrl);if(!file)return;if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5242880){setPhotoStatus('Välj en JPG-, PNG- eller WebP-bild på högst 5 MB.');return}photoObjectUrl=URL.createObjectURL(file);const img=new Image();img.onload=()=>{photoSource=img;photoOffsetX=photoOffsetY=0;photoScale=1;photoZoom.value='1';setMyPhotoMode(true);setPhotoStatus('');setProfileStatus('');drawPhotoCrop()};img.onerror=()=>{setPhotoStatus('Bilden kunde inte läsas.')};img.src=photoObjectUrl});
  photoZoom.addEventListener('input',()=>{photoScale=Number(photoZoom.value);drawPhotoCrop()});
  document.getElementById('ldv-photo-reset').addEventListener('click',()=>{photoOffsetX=photoOffsetY=0;photoScale=1;photoZoom.value='1';drawPhotoCrop()});
  let photoDrag=null;photoCanvas.addEventListener('pointerdown',e=>{if(!photoSource)return;photoDrag={x:e.clientX,y:e.clientY,ox:photoOffsetX,oy:photoOffsetY};photoCanvas.setPointerCapture(e.pointerId)});photoCanvas.addEventListener('pointermove',e=>{if(!photoDrag)return;const ratio=photoCanvas.width/photoCanvas.getBoundingClientRect().width;photoOffsetX=photoDrag.ox+(e.clientX-photoDrag.x)*ratio;photoOffsetY=photoDrag.oy+(e.clientY-photoDrag.y)*ratio;drawPhotoCrop()});for(const ev of ['pointerup','pointercancel','lostpointercapture'])photoCanvas.addEventListener(ev,()=>photoDrag=null);
  document.getElementById('ldv-myprofile-upload').addEventListener('click',async()=>{
   const file=photoFileInput.files[0];
   const personId=getPersonId();
   if(!personId||!photoSource){setPhotoStatus('Välj en bild eller öppna befintligt original för att justera utsnittet.');return}
   const storage=c.storage.from('ldv-avatars'),btn=document.getElementById('ldv-myprofile-upload');
   btn.disabled=true;setPhotoStatus('Sparar profilbild och utsnitt …');
   try{
    if(file){
     const original=await storage.upload(personId+'/avatar-full',file,{upsert:true,contentType:file.type,cacheControl:'60'});
     if(original.error)throw new Error('Originalbilden kunde inte sparas: '+original.error.message);
    }
    const blob=await new Promise(resolve=>photoCanvas.toBlob(resolve,'image/jpeg',.9));
    if(!blob)throw new Error('Kunde inte skapa profilutsnittet.');
    const result=await storage.upload(personId+'/avatar',blob,{upsert:true,contentType:'image/jpeg',cacheControl:'60'});
    if(result.error)throw result.error;
    await refreshMyPhoto();await loadHeaderProfilePhoto();closePhotoDialog();
    setProfileStatus('Profilbilden är sparad.');
   }catch(error){setPhotoStatus('Kunde inte spara bilden: '+error.message)}
   finally{btn.disabled=false}
  });
}
