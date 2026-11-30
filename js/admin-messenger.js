/* v3.87: try Messenger app on mobile, otherwise use web link. 3.218: alla länkar med data-messenger. */
(function(){
 for(const link of document.querySelectorAll('a[data-messenger]'))link.addEventListener('click',function(event){
  if(!/Android|iPhone|iPad|iPod/i.test(navigator.userAgent))return;
  event.preventDefault();
  const fallback=link.href;
  const appUrl='fb-messenger://group-thread/1690635464370920';
  let leftPage=false;
  const markHidden=()=>{if(document.visibilityState==='hidden')leftPage=true};
  document.addEventListener('visibilitychange',markHidden);
  window.location.href=appUrl;
  window.setTimeout(()=>{
   document.removeEventListener('visibilitychange',markHidden);
   if(!leftPage&&document.visibilityState==='visible')window.location.href=fallback;
  },1400);
 });
})();
