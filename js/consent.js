(function(){
  'use strict';
  var KEY='ldv_analytics_consent_v1';
  // Google Tag Manager bara på produktionens adresser och bara efter aktivt samtycke (beslut 30 november 2026).
  // Testmiljön, förhandsversioner och lokalt laddar inget GTM. Admin laddar inget GTM.
  var PRODUCTION_HOSTS=['ldv.nu','www.ldv.nu'];
  var GTM=PRODUCTION_HOSTS.indexOf(String(location.hostname).toLowerCase())>=0?'GTM-NC2XQQH3':'';
  window.dataLayer=window.dataLayer||[];
  function gtag(){window.dataLayer.push(arguments);}
  gtag('consent','default',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',wait_for_update:500});
  function saved(){try{return localStorage.getItem(KEY)}catch(e){return null}}
  function store(v){try{localStorage.setItem(KEY,v)}catch(e){}}
  var loaded=false;
  function loadGtm(){
    if(loaded||!GTM)return;
    loaded=true;
    window.dataLayer.push({'gtm.start':Date.now(),event:'gtm.js'});
    var s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtm.js?id='+GTM;
    document.head.appendChild(s);
  }
  function apply(v){
    if(v==='granted'){
      gtag('consent','update',{analytics_storage:'granted',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
      // Händelser skickas bara efter samtycke och innehåller inga personuppgifter (js/analytics.js).
      window.ldvAnalyticsAllowed=true;
      loadGtm();
    }else{
      window.ldvAnalyticsAllowed=false;
      gtag('consent','update',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
    }
  }
  window.ldvAnalyticsAllowed=false;
  var choice=saved();
  if(choice==='granted')apply('granted');
  function show(){
    if(document.getElementById('ldv-consent-panel'))return;
    var overlay=document.createElement('div');overlay.id='ldv-consent-panel';overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-label','Val av statistikcookies');
    overlay.innerHTML='<div class="ldv-consent-card"><h2>Godkänn kakor</h2><p>Vi använder kakor för att samla in statistik och förbättra appen.</p><div class="ldv-consent-actions"><button type="button" data-choice="denied">Nej tack</button><button type="button" data-choice="granted">Godkänn</button></div></div>';
    document.body.appendChild(overlay);
    var previous=document.activeElement;
    function close(){overlay.remove();if(previous&&previous.focus)previous.focus()}
    overlay.querySelectorAll('[data-choice]').forEach(function(btn){btn.addEventListener('click',function(){var v=btn.getAttribute('data-choice');store(v);apply(v);close()})});
    overlay.querySelector('button').focus();
  }
  function settings(){
    if(document.getElementById('ldv-consent-settings'))return;
    var b=document.createElement('button');b.id='ldv-consent-settings';b.type='button';b.textContent='Statistikinställningar';b.setAttribute('aria-label','Ändra statistikinställningar');b.addEventListener('click',show);(document.getElementById('ldv-menu-sheet')||document.body).appendChild(b);
  }
  function init(){settings();if(!choice)show()}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
  window.ldvSetAnalyticsConsent=function(v){if(v!=='granted'&&v!=='denied')return;store(v);if(v==='denied'&&loaded){location.reload();return}apply(v)};
})();
