/* v3.06: only one expanded card per section, including podcasts and history */
(function(){
document.querySelectorAll('main.wrap section[id]').forEach(section=>{
section.addEventListener('toggle',event=>{
const current=event.target;
if(!(current instanceof HTMLDetailsElement)||!current.open||!current.matches('details.card'))return;
if(current.matches('.travel-card,.day'))return; /* existing animated accordions already manage themselves */
section.querySelectorAll('details.card[open]').forEach(other=>{if(other!==current&&!other.matches('.travel-card,.day'))other.open=false});
},true);
});
})();
