(function(){
  'use strict';
  var lastPage='';
  var sections=['hem','program','deltagare','resinfo','mer','zoo'];
  function allowed(){return window.ldvAnalyticsAllowed===true}
  function send(name,params){
    if(!allowed())return;
    window.dataLayer=window.dataLayer||[];
    window.dataLayer.push(Object.assign({event:name,app_area:'participant'},params||{}));
  }
  function identifier(el){
    if(!el)return '';
    var raw=el.getAttribute('data-analytics')||el.getAttribute('data-go')||el.id||'';
    if(!raw){
      var cls=['home-feature','quick-card','pod-play','pod-download','pod-back','pod-forward','pod-heading','travel-card','day','zoo-start','zoo-hint','zoo-submit'];
      raw=cls.find(function(c){return el.classList.contains(c)})||'';
    }
    // Only technical identifiers: never send displayed text, names, form values or URLs.
    return /^[a-zA-Z0-9_-]{1,80}$/.test(raw)?raw:'';
  }
  function sectionOf(el){
    var section=el&&el.closest('main section[id]');
    return section&&sections.indexOf(section.id)>=0?section.id:(document.getElementById('ldv-gate')?'login':'app');
  }
  function visibleSection(){
    if(document.getElementById('ldv-gate'))return '';
    for(var i=0;i<sections.length;i++){
      var el=document.getElementById(sections[i]);
      if(el&&el.closest('main')&&!el.hidden)return sections[i];
    }
    return '';
  }
  function pageview(){
    var current=visibleSection();
    if(!current||current===lastPage)return;
    lastPage=current;
    // SPA virtual views use a distinct path; GTM must not duplicate them.
    send('ldv_virtual_page_view',{
      page_name:current,
      page_path:'/app/'+current,
      page_location:location.origin+'/app/'+current,
      page_title:'LDV | '+current
    });
  }
  document.addEventListener('click',function(e){
    var el=e.target.closest('button,a,summary,[role="button"],[data-go]');
    if(!el||el.closest('#ldv-consent-panel,#ldv-consent-settings'))return;
    if(el.closest('form')||el.matches('input,[type="submit"]')||el.closest('#ldv-code-form,#ldv-email-form'))return;
    var type=el.matches('a')?'link':el.matches('summary')?'accordion':el.hasAttribute('data-go')?'navigation':'button';
    var id=identifier(el);
    // Unidentified dynamic controls can contain participant names; skip them.
    if(!id)return;
    send('ldv_interaction',{section:sectionOf(el),element_type:type,element_name:id,action:'click'});
  },true);
  document.addEventListener('toggle',function(e){
    var el=e.target;
    if(!(el instanceof HTMLDetailsElement))return;
    var id=identifier(el)||identifier(el.querySelector('summary'));
    if(!id)return;
    send('ldv_accordion',{section:sectionOf(el),element_name:id,action:el.open?'open':'close'});
  },true);
  document.addEventListener('play',function(e){
    var audio=e.target;
    if(!(audio instanceof HTMLMediaElement))return;
    var episode=audio.closest('.pod-episode');
    if(!episode)return;
    send('ldv_media',{section:'pod',element_name:identifier(episode)||'pod_episode',action:'play'});
  },true);
  function init(){
    var main=document.querySelector('main.wrap');
    if(!main)return;
    new MutationObserver(pageview).observe(main,{subtree:true,attributes:true,attributeFilter:['hidden']});
    pageview();
    document.addEventListener('click',function(){setTimeout(pageview,0)},true);
    window.addEventListener('pageshow',pageview);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
  window.ldvTrackEvent=function(action,element,section){
    if(!/^[a-zA-Z0-9_-]{1,80}$/.test(action)||!/^[a-zA-Z0-9_-]{1,80}$/.test(element))return;
    send('ldv_feature',{action:action,element_name:element,section:/^[a-zA-Z0-9_-]{1,80}$/.test(section||'')?section:'app'});
  };
})();
