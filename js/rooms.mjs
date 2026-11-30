export function initRooms({c,getParticipants,isLoaded,loadParticipants,participantAvatar,isLdvRookie,showParticipant}){
const roomPage=document.getElementById('resinfo');
const roomCard=document.getElementById('my-roommates');
let roomRead=0;
function clearRoomCard(){
 ++roomRead;roomCard.hidden=true;roomCard.querySelector('div').replaceChildren();
}
async function refreshRoomCard(){
 if(document.documentElement.dataset.ldvPhase==='after' || roomPage.hidden || document.hidden || !navigator.onLine || document.getElementById('ldv-gate')){clearRoomCard();return}
 const read=++roomRead;
 try{
  const {data,error}=await c.rpc('ldv_v3_my_roommates');
  if(read!==roomRead)return;
  if(error || !data?.length){clearRoomCard();return}
  if(!isLoaded())await loadParticipants();
  if(read!==roomRead || document.documentElement.dataset.ldvPhase==='after'){clearRoomCard();return}
  const host=roomCard.querySelector('div');host.replaceChildren();
  for(const row of data){
   const person=getParticipants().find(p=>p.id===row.person_id);
   if(!person)continue;
   const button=document.createElement('button');button.type='button';
   button.append(participantAvatar(person,48),document.createTextNode([person.first_name,person.nickname,person.last_name].filter(Boolean).join(' ')+(isLdvRookie(person)?' 🐣':'')));
   button.addEventListener('click',()=>showParticipant(person));host.append(button);
  }
  roomCard.hidden=!host.childElementCount;
 }catch{if(read===roomRead)clearRoomCard()}
}
new MutationObserver(refreshRoomCard).observe(roomPage,{attributes:true,attributeFilter:['hidden']});
document.addEventListener('visibilitychange',refreshRoomCard);
window.addEventListener('offline',clearRoomCard);window.addEventListener('online',refreshRoomCard);
window.addEventListener('pagehide',clearRoomCard);window.setInterval(refreshRoomCard,30000);
return {clearRoomCard,refreshRoomCard};
}
