/* Spela intro på startsidan och vid inloggning. Frys aktuell logotyp på undersidor. */
(function(){
 const gif='Logos/LDV_St_Anton_2027_intro_korrigerad.gif';
 let sequence=0, lastPage='hem', still='';
 const header=()=>document.querySelector('#ldv-logo-refresh img');
 function freeze(img){if(img)img.src='Logos/LDV-Logotype-St.Anton2027-4color.svg';}
 function restart(img){if(!img)return;const url=new URL(gif,document.baseURI);url.searchParams.set('ldv_animation',Date.now()+'_'+(++sequence));img.src=url.href}
 window.ldvRestartLogoAnimation=function(page){
  const img=header();
  if(page==='hem'){if(lastPage!=='hem')restart(img)}
  else if(page&&lastPage==='hem'){freeze(img)}
  if(page)lastPage=page;
 };
 window.addEventListener('pageshow',e=>{if(e.persisted&&lastPage==='hem')restart(header())});
})();

