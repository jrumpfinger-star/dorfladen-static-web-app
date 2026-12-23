(function(){
  'use strict';
  var badge=document.getElementById('k-shop-account-badge');
  var link=document.querySelector('[data-shop-accounts]');
  if(!badge||!link) return;

  function update(){
    if(document.visibilityState==='hidden') return;
    if(window.dlHasAdminToken&&!window.dlHasAdminToken()) return;
    fetch('/api/shop-account?scope=staff',{cache:'no-store'})
      .then(function(response){
        return response.json().then(function(data){
          if(!response.ok||!data.success){
            throw new Error((data&&data.error)||'Onlinekontenstatus konnte nicht geladen werden.');
          }
          var count=(data.kunden||[]).filter(function(customer){
            var process=customer.prozess||{};
            return customer.mandatsstatus==='beantragt'
              || customer.konto_status==='loeschung_beantragt'
              || !!process.manual_task
              || ['fehlgeschlagen','unklar','ausstehend'].indexOf(process.mail_status)!==-1;
          }).length;
          badge.hidden=count===0;
          badge.textContent=count>99?'99+':String(count);
          var label=count
            ?count+' offene Onlinekonto-Vorgänge'
            :'Onlinekonten';
          link.title=label;
          link.setAttribute('aria-label',label);
        });
      })
      .catch(function(error){
        console.warn('[Kiosk] Onlinekonten-Merker konnte nicht aktualisiert werden.',error);
        badge.hidden=false;
        badge.textContent='!';
        link.title='Onlinekonten: Stand nicht aktuell';
        link.setAttribute('aria-label','Onlinekonten: Stand nicht aktuell');
      });
  }

  update();
  window.setInterval(update,120000);
  document.addEventListener('visibilitychange',update);
})();
