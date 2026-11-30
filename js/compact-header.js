(function(){
const root=document.documentElement,header=document.querySelector('main.wrap>header');if(!header)return;
const spacer=document.createElement('div');spacer.id='ldv-header-spacer';spacer.setAttribute('aria-hidden','true');header.after(spacer);
let compact=false,queued=false,originalHeight=0;
function update(){queued=false;const allowed=!root.hasAttribute('data-access-pending')&&!document.getElementById('ldv-gate');const y=window.scrollY;const next=allowed&&(compact?y>64:y>128);if(next===compact)return;if(next){root.classList.add('ldv-header-compact')}else{root.classList.remove('ldv-header-compact');}compact=next}
function schedule(){if(!queued){queued=true;requestAnimationFrame(update)}}
window.addEventListener('scroll',schedule,{passive:true});window.addEventListener('resize',()=>{if(compact){root.classList.remove('ldv-header-compact');compact=false}schedule()},{passive:true});new MutationObserver(schedule).observe(root,{attributes:true,attributeFilter:['data-access-pending']});schedule();
})();
