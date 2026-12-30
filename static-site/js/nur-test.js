/* Sichtbarkeitsfreigabe; bestehende Anmeldung und API-Berechtigungen bleiben separat. */
(function(){
  var root=document.documentElement;
  root.style.visibility='hidden';
  var ready=new Promise(function(resolve){
    if(document.readyState!=='loading')resolve();
    else document.addEventListener('DOMContentLoaded',resolve,{once:true});
  });
  function notice(message){
    document.title='Shop nicht verf\u00fcgbar';
    var main=document.createElement('main');
    main.style.cssText='max-width:560px;margin:60px auto;padding:20px;text-align:center';
    var heading=document.createElement('h1');
    heading.textContent=message;
    var link=document.createElement('a');
    link.href='/';
    link.textContent='Zur Startseite';
    main.appendChild(heading);
    main.appendChild(link);
    document.body.replaceChildren(main);
  }
  var config=fetch('/api/cms-config').then(function(response){
    if(!response.ok)throw new Error('Shop feature configuration: '+response.status);
    return response.json();
  }).then(function(result){
    if(!result.success||!result.data)throw new Error('Shop feature configuration unavailable');
    var flags=result.data.feature_flags;
    if(typeof flags==='string')flags=JSON.parse(flags);
    var params=new URLSearchParams(location.search);
    var embeddedKiosk=/\/shop-admin(?:\.html)?$/.test(location.pathname)&&window.parent!==window&&params.get('embed')==='orders'&&params.get('context')==='kiosk'&&window.parent.location.origin===location.origin;
    return window.dlFlagOn(flags,embeddedKiosk?'kiosk_shop':'orders',false);
  }).catch(function(error){
    console.error('Shop-Freigabe konnte nicht geladen werden',error);
    return null;
  });
  Promise.all([ready,config]).then(function(results){
    if(results[1]===null){
      notice('Die Shop-Freigabe konnte nicht geladen werden. Bitte lade die Seite erneut.');
    }else if(!results[1]){
      notice('Dieser Bereich ist noch nicht freigeschaltet.');
    }
    root.style.visibility='';
  });
})();