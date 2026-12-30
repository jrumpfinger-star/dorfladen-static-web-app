(function(){
  'use strict';
  var cmsEntry=document.getElementById('cms-back-kiosk');
  if(cmsEntry){
    var headerLink=document.createElement('a');
    headerLink.href='/shop-konten.html';
    headerLink.className='cms-btn cms-btn-gray';
    headerLink.setAttribute('data-shop-accounts','');
    headerLink.setAttribute('aria-label','Onlinekonten');
    headerLink.innerHTML='<i data-lucide="user-check" style="width:20px;height:20px"></i>';
    headerLink.addEventListener('click',function(event){
      if(document.getElementById('cms-panel-customers')&&window.cmsTab){event.preventDefault();window.cmsTab('customers');}
    });
    cmsEntry.parentNode.insertBefore(headerLink,cmsEntry);
    if(window.dlRefreshIcons) window.dlRefreshIcons();
  }
  var links=Array.from(document.querySelectorAll('[data-shop-accounts],a[href="/shop-konten.html"]'));
  if(!links.length) return;
  links.forEach(function(link){
    var badge=link.querySelector('#k-shop-account-badge');
    if(!badge){
      badge=document.createElement('span');
      badge.className='dl-count-badge';
      link.appendChild(badge);
    }
    badge.hidden=true;
    badge.setAttribute('data-shop-account-badge','');
    badge.setAttribute('aria-hidden','true');
  });
  var loading=false;
  function display(count){
    links.forEach(function(link){
      var badge=link.querySelector('[data-shop-account-badge]');
      badge.hidden=count===0;
      badge.textContent=count===null?'!':(count>99?'99+':String(count));
      var base=link.dataset.shopAccountsLabel||'Onlinekonten';
      var label=count===null?base+': Stand nicht aktuell':base+': '+count+(count===1?' neuer Antrag':' neue Anträge');
      link.title=label;
      link.setAttribute('aria-label',label);
    });
  }

  function update(){
    if(document.visibilityState==='hidden'||loading) return;
    if(window.dlHasAdminToken&&!window.dlHasAdminToken()) return;
    loading=true;
    fetch('/api/shop-account?scope=staff',{cache:'no-store'})
      .then(function(response){
        return response.json().then(function(data){
          if(!response.ok||!data.success){
            throw new Error((data&&data.error)||'Onlinekontenstatus konnte nicht geladen werden.');
          }
          if(!Array.isArray(data.kunden)) throw new Error('Unvollständiger Onlinekontenstatus.');
          var count=data.kunden.filter(function(customer){
            return customer.mandatsstatus==='beantragt';
          }).length;
          display(count);
        });
      })
      .catch(function(error){
        console.warn('[Onlinekonten] Antragsmerker konnte nicht aktualisiert werden.',error);
        display(null);
      }).then(function(){loading=false;});
  }

  update();
  window.setInterval(update,120000);
  document.addEventListener('visibilitychange',update);
  window.addEventListener('focus',update);
})();
