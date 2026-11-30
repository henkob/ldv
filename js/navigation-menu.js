(function(){
const sheet=document.getElementById('ldv-menu-sheet'),backdrop=document.getElementById('ldv-menu-backdrop'),close=document.getElementById('ldv-menu-close'),openButton=document.getElementById('ldv-menu-open'),main=document.querySelector('main.wrap');
function toggle(open){
 sheet.classList.toggle('open',open);backdrop.classList.toggle('open',open);close.classList.toggle('open',open);

 openButton.setAttribute('aria-expanded',String(open));
 close.inert=!open;
 sheet.inert=!open;
 main.inert=open;
 if(open) sheet.querySelector('button:not([hidden]),a[href]').focus();
 else openButton.focus();

}
sheet.inert=true;
openButton.addEventListener('click',()=>toggle(true));
close.addEventListener('click',()=>toggle(false));
backdrop.addEventListener('click',()=>toggle(false));
sheet.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>{toggle(false);window.show?.(b.dataset.go)}));
sheet.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>toggle(false)));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&sheet.classList.contains('open'))toggle(false)});
})();
