// ═══════════════════════════════════════════════════════════
//  SOCIAL POSTER + SHARING (continuation of social.js)
// ═══════════════════════════════════════════════════════════
(function(){
  'use strict';
  var M=window._socialModule;
  if(!M){console.error('[Social] social.js must be loaded before social-poster.js');return;}
  var API=M.API;
  var socialStatus=M.socialStatus;
  var socialGatherSelected=M.socialGatherSelected;
  var getFeatureFlags=M.getFeatureFlags;
  var lucideIcon=M.lucideIcon;

  // Teller-Icon fuer Mittagessen-Menues (Poster-Platzhalter, wenn kein Foto)
  var _socMealIcon=new Image();
  _socMealIcon.src='/images/mittagessen-icon.png';
  function _socMealIconReady(){return _socMealIcon.complete&&_socMealIcon.naturalWidth>0;}
  var _socMealIconPromise=new Promise(function(res){
    if(_socMealIcon.complete){res();return;}
    _socMealIcon.onload=function(){res();};_socMealIcon.onerror=function(){res();};
  });

  function socialWrapText(ctx,text,maxW){return socialWrapHard(ctx,text||'',maxW);}

  // ── Helfer: abgerundetes Rechteck ──
  function socialRoundRect(ctx,x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();}
  // ── Helfer: Bild formatfüllend (object-fit:cover) in abgerundete Box ──
  function socialDrawCover(ctx,img,x,y,w,h,r){var iw=img.width||1,ih=img.height||1;var s=Math.max(w/iw,h/ih);var dw=iw*s,dh=ih*s;var dx=x+(w-dw)/2,dy=y+(h-dh)/2;ctx.save();socialRoundRect(ctx,x,y,w,h,r);ctx.clip();ctx.drawImage(img,dx,dy,dw,dh);ctx.restore();ctx.save();socialRoundRect(ctx,x,y,w,h,r);ctx.strokeStyle='rgba(0,0,0,.08)';ctx.lineWidth=1;ctx.stroke();ctx.restore();}
  // ── Helfer: Platzhalter-Kachel (kein Foto) mit Emoji ──
  function socialDrawPlaceholder(ctx,x,y,w,h,r,emoji){ctx.save();socialRoundRect(ctx,x,y,w,h,r);var g=ctx.createLinearGradient(x,y,x,y+h);g.addColorStop(0,'#f2efe8');g.addColorStop(1,'#e6dfd2');ctx.fillStyle=g;ctx.fill();ctx.clip();ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=Math.round(h*0.4)+'px "Segoe UI Emoji","Apple Color Emoji",sans-serif';ctx.globalAlpha=0.85;ctx.fillText(emoji||'\uD83D\uDED2',x+w/2,y+h/2+2);ctx.globalAlpha=1;ctx.restore();ctx.textBaseline='alphabetic';}
  // ── Helfer: Text auf max. N Zeilen kürzen (mit …) ──
  function socialClampLines(ctx,text,maxW,maxLines){
    var words=(text||'').trim().split(/\s+/),lines=[],cur='';
    for(var i=0;i<words.length;i++){
      var test=cur?cur+' '+words[i]:words[i];
      if(ctx.measureText(test).width>maxW&&cur){lines.push(cur);cur=words[i];}
      else{cur=test;}
      if(lines.length===maxLines-1){ // letzte erlaubte Zeile: Rest anhängen und ggf. mit … kürzen
        var rest=cur;for(var j=i+1;j<words.length;j++)rest+=' '+words[j];
        if(ctx.measureText(rest).width>maxW){while(ctx.measureText(rest+'\u2026').width>maxW&&rest.length>1)rest=rest.slice(0,-1);rest+='\u2026';}
        lines.push(rest);cur='';break;
      }
    }
    if(cur)lines.push(cur);
    return lines.length?lines:[''];
  }
  function socialFmtPrice(v){var d=parseFloat(v);return (d&&isFinite(d))?d.toFixed(2).replace('.',','):(''+v);}
  // ── Umbruch mit deutscher Bindestrich-Trennung ────────────────────────────
  // Canvas kennt keine automatische Silbentrennung. Damit lange Komposita nicht
  // mitten im Wort abgeschnitten werden ("Tiramisu-Kaesekuch|en"), gilt:
  //   1. bevorzugt an vorhandenen Bindestrichen umbrechen - der Strich bleibt
  //      am Zeilenende ("Tiramisu-" / "Kaesekuchen"),
  //   2. nur als Notloesung hart trennen - dann aber MIT Trennstrich.
  function socialSplitHyphen(word){
    var out=[],cur='';
    for(var i=0;i<word.length;i++){
      var c=word.charAt(i);cur+=c;
      if((c==='-'||c==='\u2013'||c==='/')&&i<word.length-1){out.push(cur);cur='';}
    }
    if(cur)out.push(cur);
    return out;
  }
  // Zerlegt den Text in Umbruch-Einheiten. sp=true => davor darf ein Leerzeichen
  // stehen; sp=false => das Stueck gehoert zum Wort davor (Bindestrich-Trennung).
  function socialBreakTokens(text){
    var out=[];
    (text||'').trim().split(/\s+/).forEach(function(w){
      if(!w)return;
      socialSplitHyphen(w).forEach(function(p,i){out.push({t:p,sp:i===0});});
    });
    return out;
  }
  // Notumbruch eines Wortes, das selbst in keine Zeile passt - mit Trennstrich.
  function socialBreakLong(ctx,word,maxW,lines){
    var rest=word,guard=0;
    while(rest&&ctx.measureText(rest).width>maxW&&guard++<200){
      var cut=rest.length-1;
      while(cut>1&&ctx.measureText(rest.substring(0,cut)+'-').width>maxW)cut--;
      if(cut<2)break;
      lines.push(rest.substring(0,cut)+'-');
      rest=rest.substring(cut);
    }
    return rest;
  }
  // Umbruch inkl. Bindestrich-Trennung zu langer Einzelwoerter
  function socialWrapHard(ctx,text,maxW){
    var toks=socialBreakTokens(text),lines=[],cur='';
    function fits(s){return ctx.measureText(s).width<=maxW;}
    toks.forEach(function(tk){
      if(!cur){cur=fits(tk.t)?tk.t:socialBreakLong(ctx,tk.t,maxW,lines);return;}
      var test=cur+(tk.sp?' ':'')+tk.t;
      if(fits(test)){cur=test;return;}
      lines.push(cur);
      cur=fits(tk.t)?tk.t:socialBreakLong(ctx,tk.t,maxW,lines);
    });
    if(cur)lines.push(cur);
    return lines.length?lines:[''];
  }
  // Waehlt die groesste Schrift, bei der der Name in <=maxLines passt (sonst kuerzt).
  function socialFitName(ctx,text,maxW,maxLines,sizes,weight){
    weight=weight||'700';
    for(var i=0;i<sizes.length;i++){
      ctx.font=weight+' '+sizes[i]+'px "Segoe UI",system-ui,sans-serif';
      var lines=socialWrapHard(ctx,text,maxW);
      if(lines.length<=maxLines)return {lines:lines,size:sizes[i]};
    }
    var last=sizes[sizes.length-1];ctx.font=weight+' '+last+'px "Segoe UI",system-ui,sans-serif';
    var ls=socialWrapHard(ctx,text,maxW);
    if(ls.length>maxLines){ls=ls.slice(0,maxLines);var l=ls[maxLines-1];while(ctx.measureText(l+'\u2026').width>maxW&&l.length>1)l=l.slice(0,-1);ls[maxLines-1]=l+'\u2026';}
    return {lines:ls,size:last};
  }
  // Waehlt die groesste Schrift, bei der der VOLLSTAENDIGE Name in die
  // verfuegbare Hoehe passt. Es wird bewusst NICHT mit "..." gekuerzt - lieber
  // eine Zeile mehr bzw. eine Stufe kleinere Schrift als abgeschnittener Text.
  // Passt der Name selbst bei kleinster Schrift nicht in maxH, waechst die
  // Kachel mit (der Aufrufer leitet die Kachelhoehe aus blockH ab).
  function socialFitNameBox(ctx,text,maxW,maxH,hardMax,sizes,weight){
    weight=weight||'700';
    var fallback=null;
    for(var i=0;i<sizes.length;i++){
      ctx.font=weight+' '+sizes[i]+'px "Segoe UI",system-ui,sans-serif';
      var lines=socialWrapHard(ctx,text,maxW);
      var lh=Math.round(sizes[i]*1.16);
      var h=sizes[i]+(lines.length-1)*lh;
      if(lines.length<=hardMax){
        if(h<=maxH)return {lines:lines,size:sizes[i],lh:lh};
        fallback={lines:lines,size:sizes[i],lh:lh}; // kleinste noch erlaubte Stufe
      }
    }
    if(fallback)return fallback;
    // Selbst die kleinste Schrift braucht mehr Zeilen als erlaubt -> kuerzen.
    var last=sizes[sizes.length-1];ctx.font=weight+' '+last+'px "Segoe UI",system-ui,sans-serif';
    var ls=socialWrapHard(ctx,text,maxW);
    if(ls.length>hardMax){ls=ls.slice(0,hardMax);var l=ls[hardMax-1];while(ctx.measureText(l+'\u2026').width>maxW&&l.length>1)l=l.slice(0,-1);ls[hardMax-1]=l+'\u2026';}
    return {lines:ls,size:last,lh:Math.round(last*1.16)};
  }

  // Ziel-Datum des Posters: heute, oder MORGEN wenn im Wizard "Morgen" gewaehlt ist.
  // Damit stimmen Wochentag/Datum im Poster mit dem tatsaechlichen Post-Tag ueberein
  // (z.B. "Morgen im Dorfladen - Mittwoch" -> Datumszeile/Kategorie zeigen Mittwoch).
  // _socDateOverride: setzt das Datum voruebergehend fest. Wird gebraucht, wenn
  // ein bereits gespeicherter Post nachtraeglich als Bild gezeichnet wird - dann
  // muss das Poster SEIN Datum tragen, nicht das heutige.
  var _socDateOverride=null;
  function socialPosterDate(){if(_socDateOverride)return new Date(_socDateOverride.getTime());var d=new Date();if(window._socSelectedDay==='morgen'){d=new Date(d.getTime()+86400000);}return d;}

  function socialDrawPoster(canvas,ctx,W,selected,titel,freitext,loadedImgs,SCALE,hideFooter,hideHeader){
    SCALE=SCALE||1;
    var PAD=16, GAP=12, CARD_R=16, CARD_PAD=14;
    var IMG_W=W-PAD*2, IMG_H=Math.round(IMG_W*0.55);
    var cats={};selected.forEach(function(p){var c=p.kategorie||'Sonstiges';if(!cats[c])cats[c]=[];cats[c].push(p);});
    var catKeys=Object.keys(cats);
    var catIcons={'Mittagessen':'\uD83C\uDF5D','Kuchen':'\uD83C\uDF70','Obst & Gemuese':'\uD83E\uDD66','Aufstriche':'\uD83E\uDD57'};
    var mc=document.createElement('canvas'),mx=mc.getContext('2d');
    var freitextLines=[];if(freitext&&!hideHeader){mx.font='15px "Segoe UI",system-ui,sans-serif';freitextLines=socialWrapText(mx,freitext,W-PAD*2-8);}
    var HEADER_H=hideHeader?8:92;var contentH=HEADER_H+(freitextLines.length?(10+freitextLines.length*20+6):8);var layout=[];
    catKeys.forEach(function(cat,ci){
      contentH+=ci===0?4:20;layout.push({type:'cat',cat:cat,y:contentH});contentH+=34;
      cats[cat].forEach(function(p){
        if(loadedImgs[p.id]){var nf=socialFitName(mx,p.name,IMG_W-CARD_PAD*2,3,[30,28,26,24,22],'bold');var nl=nf.lines;var nlh=Math.round(nf.size*1.26);var cardH=IMG_H+CARD_PAD+nl.length*nlh+(p.ab_uhr?28:0)+(p.preis?40:0)+CARD_PAD;layout.push({type:'card',p:p,y:contentH,hasImg:true,nl:nl,nsize:nf.size,nlh:nlh,cardH:cardH});contentH+=cardH+GAP;}
        else{mx.font='bold 25px "Segoe UI",system-ui,sans-serif';var nf2=socialFitName(mx,p.name||'',IMG_W-CARD_PAD*2-110,2,[25,23,21,19],'bold');var nlh2=Math.round(nf2.size*1.2);var cardH2=Math.max((p.ab_uhr?80:66),nf2.lines.length*nlh2+(p.ab_uhr?36:24)+18);layout.push({type:'card',p:p,y:contentH,hasImg:false,nl:nf2.lines,nsize:nf2.size,nlh:nlh2,cardH:cardH2});contentH+=cardH2+GAP;}
      });
    });
    contentH+=8;var H=Math.max(200,contentH);
    canvas.width=W*SCALE;canvas.height=H*SCALE;ctx.setTransform(SCALE,0,0,SCALE,0,0);
    ctx.fillStyle='#faf9f6';ctx.fillRect(0,0,W,H);
    if(!hideHeader){
    var grad=ctx.createLinearGradient(0,0,W,HEADER_H);grad.addColorStop(0,'#2e7d4f');grad.addColorStop(1,'#245f3d');ctx.fillStyle=grad;ctx.fillRect(0,0,W,HEADER_H);
    ctx.fillStyle='#fff';ctx.textAlign='center';ctx.font='900 30px "Segoe UI",system-ui,sans-serif';ctx.fillText(titel||'Heute im Dorfladen',W/2,50);
    var now=socialPosterDate();var days=['Sonntag','Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag'];var months=['Januar','Februar','Maerz','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];
    ctx.font='600 15px "Segoe UI",system-ui,sans-serif';ctx.fillStyle='rgba(255,255,255,0.92)';ctx.fillText(days[now.getDay()]+' \u00b7 '+now.getDate()+'. '+months[now.getMonth()],W/2,76);
    if(freitextLines.length){ctx.fillStyle='#374151';ctx.font='15px "Segoe UI",system-ui,sans-serif';ctx.textAlign='center';var fty=HEADER_H+24;freitextLines.forEach(function(line){ctx.fillText(line,W/2,fty);fty+=20;});}
    }
    function roundRect(x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();}
    function roundTop(x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.lineTo(x+w-r,y);ctx.arcTo(x+w,y,x+w,y+r,r);ctx.lineTo(x+w,y+h);ctx.lineTo(x,y+h);ctx.lineTo(x,y+r);ctx.arcTo(x,y,x+r,y,r);ctx.closePath();}
    function drawCover(img,x,y,w,h){var iw=img.width,ih=img.height;var s=Math.max(w/iw,h/ih);var sw=w/s,sh=h/s;var sx=(iw-sw)/2,sy=(ih-sh)/2;ctx.drawImage(img,sx,sy,sw,sh,x,y,w,h);}
    function timeBadge(x,topY,time){var label='\u23F0 ab '+time+' Uhr';ctx.font='bold 13px "Segoe UI",system-ui,sans-serif';var tw=ctx.measureText(label).width;var padX=9,bh=23,bw=tw+padX*2;ctx.save();roundRect(x,topY,bw,bh,7);ctx.fillStyle='#fef2f2';ctx.fill();ctx.strokeStyle='#dc2626';ctx.lineWidth=1.5;ctx.stroke();ctx.fillStyle='#dc2626';ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillText(label,x+padX,topY+bh/2+1);ctx.restore();ctx.textBaseline='alphabetic';}
    layout.forEach(function(it){
      if(it.type==='cat'){ctx.textAlign='left';ctx.fillStyle='#2e7d4f';ctx.font='900 24px "Segoe UI",system-ui,sans-serif';var label=(catIcons[it.cat]||'')+' '+it.cat;ctx.fillText(label,PAD,it.y+20);var tw=ctx.measureText(label).width;ctx.strokeStyle='rgba(46,125,79,0.25)';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(PAD+tw+12,it.y+14);ctx.lineTo(W-PAD,it.y+14);ctx.stroke();return;}
      var p=it.p,cx=PAD,cy=it.y,cw=IMG_W,ch=it.cardH;
      ctx.save();roundRect(cx,cy,cw,ch,CARD_R);ctx.fillStyle='#fff';ctx.fill();ctx.strokeStyle='#eee';ctx.lineWidth=1;ctx.stroke();ctx.restore();
      if(it.hasImg){
        ctx.save();roundTop(cx,cy,cw,IMG_H,CARD_R);ctx.clip();drawCover(loadedImgs[p.id],cx,cy,cw,IMG_H);ctx.restore();
        var tx=cx+CARD_PAD,tyy=cy+IMG_H+CARD_PAD;ctx.textAlign='left';ctx.fillStyle='#1f2937';ctx.font='bold '+(it.nsize||30)+'px "Segoe UI",system-ui,sans-serif';
        it.nl.forEach(function(line){ctx.fillText(line,tx,tyy+(it.nsize||30)-4);tyy+=(it.nlh||38);});
        if(p.ab_uhr){timeBadge(tx,tyy,p.ab_uhr);tyy+=28;}
        if(p.preis){ctx.fillStyle='#2e7d4f';ctx.font='900 32px "Segoe UI",system-ui,sans-serif';var dp=parseFloat(p.preis);ctx.fillText((dp&&isFinite(dp)?dp.toFixed(2):p.preis)+' \u20AC',tx,tyy+30);}
      } else {
        var tx2=cx+CARD_PAD,midY=cy+ch/2;ctx.textAlign='left';ctx.fillStyle='#1f2937';ctx.font='bold '+(it.nsize||25)+'px "Segoe UI",system-ui,sans-serif';
        var nlines=it.nl||[p.name],nblockH=nlines.length*(it.nlh||30);
        var nty=cy+Math.max(10,Math.round((ch-nblockH-(p.ab_uhr?30:0))/2));
        nlines.forEach(function(line){ctx.fillText(line,tx2,nty+(it.nsize||25)-4);nty+=(it.nlh||30);});
        if(p.ab_uhr){timeBadge(tx2,nty+2,p.ab_uhr);}
        if(p.preis){ctx.textAlign='right';ctx.fillStyle='#2e7d4f';ctx.font='900 28px "Segoe UI",system-ui,sans-serif';var dp2=parseFloat(p.preis);ctx.fillText((dp2&&isFinite(dp2)?dp2.toFixed(2):p.preis)+' \u20AC',cx+cw-CARD_PAD,midY+9);ctx.textAlign='left';}
      }
    });
    if(!selected.length){ctx.fillStyle='#9ca3af';ctx.font='italic 16px "Segoe UI",system-ui,sans-serif';ctx.textAlign='center';ctx.fillText('Bitte Produkte oben auswaehlen...',W/2,H/2);}
  }

  // ── Kompakt-Grafik (EIN Bild, ~4:5) fuer WhatsApp ──────────────────────────
  // Header + bis zu 3 Quer-Kacheln (links Foto, rechts grosser Text). Passt
  // komplett in WhatsApps 4:5-Vorschau, daher kein Aufteilen/Umsortieren noetig.
  var SOC_COMPACT_ICONS={'Mittagessen':'\uD83C\uDF7D\uFE0F','Kuchen':'\uD83C\uDF70','Obst & Gemuese':'\uD83E\uDD66','Aufstriche':'\uD83E\uDD57','Salate':'\uD83E\uDD57','Sonstiges':'\uD83D\uDED2','Fleisch':'\uD83E\uDD69','Brot':'\uD83C\uDF5E'};
  function socialRoundLeft(ctx,x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.lineTo(x+w,y);ctx.lineTo(x+w,y+h);ctx.lineTo(x+r,y+h);ctx.arcTo(x,y+h,x,y+h-r,r);ctx.lineTo(x,y+r);ctx.arcTo(x,y,x+r,y,r);ctx.closePath();}
  function socialDrawCompact(canvas,ctx,W,selected,titel,loadedImgs,SCALE){
    SCALE=SCALE||2;
    var items=selected.slice(0,(window.SOC_MAX_ITEMS||3));
    var PAD=16, GAP=12, HEADER_H=92, TILE_R=20, INNER=13;
    var n=Math.max(1,items.length);
    var tw=W-PAD*2;
    // Foto behaelt seine volle Breite (46%). Platz fuer den Namen wird ueber
    // engere Abstaende gewonnen, NICHT durch ein kleineres Foto.
    var photoW=Math.round(tw*0.46);
    var bx=PAD+photoW+16, bw=tw-photoW-16-12;
    var priceSize=(n>=3?28:31);
    // Zielformat 4:5 (Hochkant) - das groesste Format, das WhatsApp ohne
    // Beschnitt in voller Hoehe anzeigt. Daraus ergibt sich die Soll-Hoehe je
    // Kachel; sie legt fest, wie viel Platz der Name bekommt.
    var topAfterHeader=HEADER_H+GAP;
    var targetH=Math.round(W*(n>=2?1.25:0.66));
    var availH=targetH-topAfterHeader-(n-1)*GAP-GAP;
    var nominalTileH=Math.floor(availH/n);
    var NAME_SIZES=[26,24,22,21,20,19,18,17,16];
    var HARD_MAX_LINES=(n>=3?5:7);
    var GROW=1.12; // Kachel darf leicht wachsen, bevor die Schrift schrumpft
    // 1) Mess-Durchlauf: Namen so setzen, dass sie VOLLSTAENDIG passen (kein
    //    "..."), und daraus den Textblock je Kachel bestimmen.
    var meas=items.map(function(p){
      var catH=25;
      var badgeBlock=p.ab_uhr?(25+8):0;
      var priceBlock=p.preis?(priceSize+2):0;
      var nameBoxH=Math.round(nominalTileH*GROW)-INNER*2-catH-badgeBlock-priceBlock;
      var fit=socialFitNameBox(ctx,p.name,bw,Math.max(24,nameBoxH),HARD_MAX_LINES,NAME_SIZES,'700');
      var lh=fit.lh;
      var nameH=fit.size+(fit.lines.length-1)*lh;
      var blockH=catH+nameH+badgeBlock+priceBlock;
      return {p:p,fit:fit,lh:lh,catH:catH,nameH:nameH,blockH:blockH};
    });
    // GLEICH GROSSE Kacheln: die verfuegbare Hoehe wird gleichmaessig verteilt.
    // Braucht ein Name mehr Platz, wachsen ALLE Kacheln mit (statt zu kuerzen).
    var minContentH=0;meas.forEach(function(m){minContentH=Math.max(minContentH,m.blockH+INNER*2);});
    var tileH=Math.max(minContentH,nominalTileH);
    meas.forEach(function(m){m.tileH=tileH;});
    var tilesH=tileH*n;
    var H=topAfterHeader+tilesH+(n-1)*GAP+GAP;
    canvas.width=W*SCALE;canvas.height=H*SCALE;ctx.setTransform(SCALE,0,0,SCALE,0,0);
    ctx.fillStyle='#faf9f6';ctx.fillRect(0,0,W,H);
    // Kopf
    var grad=ctx.createLinearGradient(0,0,W,HEADER_H);grad.addColorStop(0,'#2e7d4f');grad.addColorStop(1,'#245f3d');ctx.fillStyle=grad;ctx.fillRect(0,0,W,HEADER_H);
    ctx.fillStyle='#fff';ctx.textAlign='center';ctx.textBaseline='alphabetic';
    var _htitle=titel||'Heute im Dorfladen';var _hsize=34;ctx.font='800 '+_hsize+'px "Segoe UI",system-ui,sans-serif';while(_hsize>22&&ctx.measureText(_htitle).width>W-44){_hsize-=1;ctx.font='800 '+_hsize+'px "Segoe UI",system-ui,sans-serif';}ctx.fillText(_htitle,W/2,50);
    var now=socialPosterDate();var days=['Sonntag','Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag'];var months=['Januar','Februar','Maerz','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];
    ctx.font='600 16px "Segoe UI",system-ui,sans-serif';ctx.fillStyle='rgba(255,255,255,0.90)';ctx.fillText(days[now.getDay()]+' \u00b7 '+now.getDate()+'. '+months[now.getMonth()],W/2,76);
    // 2) Kacheln zeichnen
    var tx=PAD, ty=topAfterHeader;
    meas.forEach(function(m){
      var p=m.p;var th=m.tileH;
      // Karte
      ctx.save();socialRoundRect(ctx,tx,ty,tw,th,TILE_R);ctx.fillStyle='#fff';ctx.fill();ctx.strokeStyle='#ececec';ctx.lineWidth=1;ctx.stroke();ctx.restore();
      // Foto links (oder Platzhalter)
      var cat=p.kategorie||'Sonstiges';var emoji=SOC_COMPACT_ICONS[cat]||'\uD83D\uDED2';
      ctx.save();socialRoundLeft(ctx,tx,ty,photoW,th,TILE_R);ctx.clip();
      var img=loadedImgs&&loadedImgs[p.id];var iw=img?(img.naturalWidth||img.width):0,ih=img?(img.naturalHeight||img.height):0;
      if(img&&iw&&ih){
        // Ratio des Bildes beibehalten (contain). Randbereiche je nach Modus:
        // 'blur' = unscharfe formatfuellende Version, 'plain' = weiss,
        // 'tint' = heller Grauton-Verlauf (Default). 'cover' = beschnitten.
        var _fill=window.SOC_PHOTO_FILL||'tint';
        if(_fill==='cover'){
          var cs2=Math.max(photoW/iw,th/ih);var c2dw=iw*cs2,c2dh=ih*cs2;
          ctx.drawImage(img,tx+(photoW-c2dw)/2,ty+(th-c2dh)/2,c2dw,c2dh);
        }else{
          // Hintergrundfarbe (fuer Fade referenziert)
          var _bgTop='#eef1ef',_bgBot='#dde3df';
          if(_fill==='blur'){
            var cs=Math.max(photoW/iw,th/ih);var cdw=iw*cs,cdh=ih*cs;
            ctx.save();try{ctx.filter='blur(18px)';}catch(e){}
            ctx.drawImage(img,tx+(photoW-cdw)/2,ty+(th-cdh)/2,cdw,cdh);
            ctx.restore();
            ctx.fillStyle='rgba(255,255,255,0.10)';ctx.fillRect(tx,ty,photoW,th);
          }else if(_fill==='tint'){
            var _tc=window.SOC_TINT_GRAD||[['#f1f3f1',0],['#e0e5e2',1]];
            _bgTop=_tc[0][0];_bgBot=_tc[_tc.length-1][0];
            var tg=ctx.createLinearGradient(tx,ty,tx+photoW,ty+th);
            _tc.forEach(function(st){tg.addColorStop(st[1],st[0]);});
            ctx.fillStyle=tg;ctx.fillRect(tx,ty,photoW,th);
          }else{
            _bgTop=_bgBot='#ffffff';
            ctx.fillStyle='#fff';ctx.fillRect(tx,ty,photoW,th);
          }
          var s=Math.min(photoW/iw,th/ih);var dw=iw*s,dh=ih*s;
          var dx=tx+(photoW-dw)/2,dy=ty+(th-dh)/2;
          ctx.drawImage(img,dx,dy,dw,dh);
          // Weiches Auslaufen der Bildkanten in den Hintergrund (kein harter Cut):
          // an jeder Kante ein schmaler Verlauf von Hintergrundfarbe -> transparent.
          if(_fill!=='blur'){
            // Dezentere Kantenweichzeichnung (weniger extrem als bisher)
            var fade=Math.round(Math.min(dw,dh)*0.08);if(fade>22)fade=22;if(fade<4)fade=4;
            var hexA=function(hex,a){var h=hex.replace('#','');var r=parseInt(h.substr(0,2),16),g2=parseInt(h.substr(2,2),16),b=parseInt(h.substr(4,2),16);return 'rgba('+r+','+g2+','+b+','+a+')';};
            // nur ueberlappende Bereiche mit Foto abdecken
            var ix0=Math.max(dx,tx),ix1=Math.min(dx+dw,tx+photoW),iy0=Math.max(dy,ty),iy1=Math.min(dy+dh,ty+th);
            var iwR=ix1-ix0,ihR=iy1-iy0;
            // oben
            var gT=ctx.createLinearGradient(0,dy,0,dy+fade);gT.addColorStop(0,hexA(_bgTop,1));gT.addColorStop(1,hexA(_bgTop,0));ctx.fillStyle=gT;ctx.fillRect(ix0,dy,iwR,fade);
            // unten
            var gB=ctx.createLinearGradient(0,dy+dh,0,dy+dh-fade);gB.addColorStop(0,hexA(_bgBot,1));gB.addColorStop(1,hexA(_bgBot,0));ctx.fillStyle=gB;ctx.fillRect(ix0,dy+dh-fade,iwR,fade);
            // links
            var gL=ctx.createLinearGradient(dx,0,dx+fade,0);gL.addColorStop(0,hexA(_bgTop,1));gL.addColorStop(1,hexA(_bgTop,0));ctx.fillStyle=gL;ctx.fillRect(dx,iy0,fade,ihR);
            // rechts
            var gR=ctx.createLinearGradient(dx+dw,0,dx+dw-fade,0);gR.addColorStop(0,hexA(_bgBot,1));gR.addColorStop(1,hexA(_bgBot,0));ctx.fillStyle=gR;ctx.fillRect(dx+dw-fade,iy0,fade,ihR);
          }
        }
      }
      else{var g=ctx.createLinearGradient(tx,ty,tx,ty+th);g.addColorStop(0,'#f2efe8');g.addColorStop(1,'#e6dfd2');ctx.fillStyle=g;ctx.fillRect(tx,ty,photoW,th);
        if(cat==='Mittagessen'&&_socMealIconReady()){var _iw=_socMealIcon.naturalWidth,_ih=_socMealIcon.naturalHeight,_box=Math.min(photoW-40,th-24,170),_s=Math.min(_box/_iw,_box/_ih),_dw=_iw*_s,_dh=_ih*_s;ctx.globalAlpha=.9;ctx.drawImage(_socMealIcon,tx+photoW/2-_dw/2,ty+(th-_dh)/2,_dw,_dh);ctx.globalAlpha=1;}
        else{ctx.fillStyle='rgba(0,0,0,.5)';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=Math.round(Math.min(th,photoW)*0.34)+'px "Segoe UI Emoji","Apple Color Emoji",sans-serif';ctx.globalAlpha=.85;ctx.fillText(emoji,tx+photoW/2,ty+th/2);ctx.globalAlpha=1;}}
      ctx.restore();ctx.textBaseline='alphabetic';
      // Text rechts (vertikal zentriert)
      var sy=ty+Math.max(10,Math.round((th-m.blockH)/2));
      ctx.textAlign='left';ctx.textBaseline='alphabetic';ctx.fillStyle='#2e7d4f';ctx.font='700 17px "Segoe UI",system-ui,sans-serif';
      ctx.fillText(emoji+' '+cat, bx, sy+17);
      ctx.fillStyle='#233';ctx.font='700 '+m.fit.size+'px "Segoe UI",system-ui,sans-serif';
      var nameTop=sy+m.catH;m.fit.lines.forEach(function(line,i){ctx.fillText(line,bx,nameTop+m.fit.size+i*m.lh);});
      var cy2=nameTop+m.nameH+10;
      if(p.ab_uhr){var label='\u23F0 ab '+p.ab_uhr+' Uhr';ctx.font='600 13px "Segoe UI",system-ui,sans-serif';var lw=ctx.measureText(label).width;var padX=9,bwb=lw+padX*2,badgeBH=25;ctx.save();socialRoundRect(ctx,bx,cy2,bwb,badgeBH,8);ctx.fillStyle='#fef2f2';ctx.fill();ctx.strokeStyle='#dc2626';ctx.lineWidth=1.3;ctx.stroke();ctx.fillStyle='#dc2626';ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillText(label,bx+padX,cy2+badgeBH/2+1);ctx.restore();ctx.textBaseline='alphabetic';cy2+=badgeBH+8;}
      if(p.preis){ctx.fillStyle='#2e7d4f';ctx.font='700 '+priceSize+'px "Segoe UI",system-ui,sans-serif';ctx.fillText(socialFmtPrice(p.preis)+' \u20AC', bx, cy2+priceSize-4);}
      ty+=th+GAP;
    });
    return {W:W,H:H};
  }
  M.socialDrawCompact=socialDrawCompact;

  function socialDrawMealPosterAuto(canvas,ctx,W,mtItems,loadedImgs,SCALE,headerOpts){
    // Zeichnet das Mittagessen im GLEICHEN Kartenstil wie die Artikel
    // (socialDrawPoster): gruene Kategorie-Kopfzeile + weisse Karten mit Bild
    // oben (bzw. Teller-Icon als Platzhalter), Name fett, Preis gross gruen.
    // headerOpts (optional): {titel,freitext} -> zeichnet den grossen gruenen
    // Titel-Kopf oben (wenn Mittagessen an erster Stelle im Poster steht).
    SCALE=SCALE||1;
    var PAD=16, GAP=12, CARD_R=16, CARD_PAD=14;
    var IMG_W=W-PAD*2, IMG_H=Math.round(IMG_W*0.55);
    var multi=mtItems.length>1;
    var days=['Sonntag','Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag'];
    var months=['Januar','Februar','Maerz','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];
    var headLabel='\uD83C\uDF7D\uFE0F Mittagessen \u00b7 '+days[socialPosterDate().getDay()];
    var mc=document.createElement('canvas'),mx=mc.getContext('2d');
    // Optionaler grosser Titel-Kopf oben
    var HEADER_H=92;
    var freitextLines=[];
    if(headerOpts&&headerOpts.freitext){mx.font='15px "Segoe UI",system-ui,sans-serif';freitextLines=socialWrapText(mx,headerOpts.freitext,W-PAD*2-8);}
    var topOffset=headerOpts?(HEADER_H+(freitextLines.length?(10+freitextLines.length*20+6):8)):0;
    // Mess-Durchlauf
    var contentH=topOffset+12+34;var layout=[];
    mtItems.forEach(function(meal,idx){
      var hasImg=!!(loadedImgs&&loadedImgs[meal.id]);
      mx.font='bold 30px "Segoe UI",system-ui,sans-serif';
      var nf=socialFitName(mx,meal.name||'',IMG_W-CARD_PAD*2,3,[30,28,26,24,22],'bold');var nl=nf.lines;var nlh=Math.round(nf.size*1.26);
      var imgAreaH=IMG_H; // Mittagessen-Kachel gleich gross wie Artikel-Karten
      var cardH=imgAreaH+CARD_PAD+(multi?24:0)+nl.length*nlh+(meal.ab_uhr?28:0)+(meal.preis?40:0)+CARD_PAD;
      layout.push({meal:meal,idx:idx,hasImg:hasImg,nl:nl,nsize:nf.size,nlh:nlh,cardH:cardH,imgAreaH:imgAreaH});
      contentH+=cardH+GAP;
    });
    contentH+=8;var H=Math.max(200,contentH);
    canvas.width=W*SCALE;canvas.height=H*SCALE;ctx=canvas.getContext('2d');ctx.setTransform(SCALE,0,0,SCALE,0,0);
    ctx.fillStyle='#faf9f6';ctx.fillRect(0,0,W,H);
    function roundRect(x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();}
    function roundTop(x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.lineTo(x+w-r,y);ctx.arcTo(x+w,y,x+w,y+r,r);ctx.lineTo(x+w,y+h);ctx.lineTo(x,y+h);ctx.lineTo(x,y+r);ctx.arcTo(x,y,x+r,y,r);ctx.closePath();}
    function drawCover(img,x,y,w,h){var iw=img.width,ih=img.height;var s=Math.max(w/iw,h/ih);var sw=w/s,sh=h/s;var sx=(iw-sw)/2,sy=(ih-sh)/2;ctx.drawImage(img,sx,sy,sw,sh,x,y,w,h);}
    function timeBadge(x,topY,time){var label='\u23F0 ab '+time+' Uhr';ctx.font='bold 13px "Segoe UI",system-ui,sans-serif';var tw=ctx.measureText(label).width;var padX=9,bh=23,bw=tw+padX*2;ctx.save();roundRect(x,topY,bw,bh,7);ctx.fillStyle='#fef2f2';ctx.fill();ctx.strokeStyle='#dc2626';ctx.lineWidth=1.5;ctx.stroke();ctx.fillStyle='#dc2626';ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillText(label,x+padX,topY+bh/2+1);ctx.restore();ctx.textBaseline='alphabetic';}
    // Optionaler grosser gruener Titel-Kopf (identisch zu socialDrawPoster)
    if(headerOpts){
      var grad=ctx.createLinearGradient(0,0,W,HEADER_H);grad.addColorStop(0,'#2e7d4f');grad.addColorStop(1,'#245f3d');ctx.fillStyle=grad;ctx.fillRect(0,0,W,HEADER_H);
      ctx.fillStyle='#fff';ctx.textAlign='center';ctx.font='900 30px "Segoe UI",system-ui,sans-serif';ctx.fillText(headerOpts.titel||'Heute im Dorfladen',W/2,50);
      var hnow=socialPosterDate();ctx.font='600 15px "Segoe UI",system-ui,sans-serif';ctx.fillStyle='rgba(255,255,255,0.92)';ctx.fillText(days[hnow.getDay()]+' \u00b7 '+hnow.getDate()+'. '+months[hnow.getMonth()],W/2,76);
      if(freitextLines.length){ctx.fillStyle='#374151';ctx.font='15px "Segoe UI",system-ui,sans-serif';ctx.textAlign='center';var fty=HEADER_H+24;freitextLines.forEach(function(line){ctx.fillText(line,W/2,fty);fty+=20;});}
    }
    // Kategorie-Kopfzeile (identisch zum Artikel-Stil)
    var hy=topOffset+12;ctx.textAlign='left';ctx.fillStyle='#2e7d4f';ctx.font='900 24px "Segoe UI",system-ui,sans-serif';
    ctx.fillText(headLabel,PAD,hy+20);var htw=ctx.measureText(headLabel).width;
    ctx.strokeStyle='rgba(46,125,79,0.25)';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(PAD+htw+12,hy+14);ctx.lineTo(W-PAD,hy+14);ctx.stroke();
    var y=topOffset+12+34;
    layout.forEach(function(it){
      var meal=it.meal,cx=PAD,cy=y,cw=IMG_W,ch=it.cardH;
      ctx.save();roundRect(cx,cy,cw,ch,CARD_R);ctx.fillStyle='#fff';ctx.fill();ctx.strokeStyle='#eee';ctx.lineWidth=1;ctx.stroke();ctx.restore();
      // Bild oben bzw. Teller-Icon-Platzhalter
      if(it.hasImg){ctx.save();roundTop(cx,cy,cw,it.imgAreaH,CARD_R);ctx.clip();drawCover(loadedImgs[meal.id],cx,cy,cw,it.imgAreaH);ctx.restore();}
      else{ctx.save();roundTop(cx,cy,cw,it.imgAreaH,CARD_R);var g=ctx.createLinearGradient(cx,cy,cx,cy+it.imgAreaH);g.addColorStop(0,'#f2efe8');g.addColorStop(1,'#e6dfd2');ctx.fillStyle=g;ctx.fill();ctx.clip();if(_socMealIconReady()){var _iw=_socMealIcon.naturalWidth,_ih=_socMealIcon.naturalHeight,_box=Math.min(it.imgAreaH-56,240),_s=Math.min(_box/_iw,_box/_ih),_dw=_iw*_s,_dh=_ih*_s;ctx.drawImage(_socMealIcon,cx+cw/2-_dw/2,cy+(it.imgAreaH-_dh)/2,_dw,_dh);}else{ctx.fillStyle='#c8b79b';ctx.font='72px "Segoe UI Emoji","Segoe UI Symbol","Segoe UI",system-ui,sans-serif';ctx.textAlign='center';ctx.fillText('\uD83C\uDF7D',cx+cw/2,cy+it.imgAreaH/2+24);}ctx.restore();}
      var tx=cx+CARD_PAD,tyy=cy+it.imgAreaH+CARD_PAD;
      if(multi){ctx.textAlign='left';ctx.fillStyle='#2e7d4f';ctx.font='900 15px "Segoe UI",system-ui,sans-serif';ctx.fillText('MEN\u00dc '+(it.idx+1),tx,tyy+14);tyy+=24;}
      ctx.textAlign='left';ctx.fillStyle='#1f2937';ctx.font='bold '+(it.nsize||30)+'px "Segoe UI",system-ui,sans-serif';
      it.nl.forEach(function(line){ctx.fillText(line,tx,tyy+(it.nsize||30)-4);tyy+=(it.nlh||38);});
      if(meal.ab_uhr){timeBadge(tx,tyy,meal.ab_uhr);tyy+=28;}
      if(meal.preis){ctx.fillStyle='#2e7d4f';ctx.font='900 34px "Segoe UI",system-ui,sans-serif';var dp=parseFloat(meal.preis);ctx.fillText((dp&&isFinite(dp)?dp.toFixed(2):meal.preis)+' \u20AC',tx,tyy+32);}
      y+=ch+GAP;
    });
  }

  // Expose draw functions on module
  M.socialDrawPoster=socialDrawPoster;
  M.socialDrawMealPosterAuto=socialDrawMealPosterAuto;
  M.socialWrapText=socialWrapText;

  // --- Bild-Cache ueber Vorschau-Laeufe hinweg ---------------------------------
  // Einmal geladene Bilder stehen danach SYNCHRON zur Verfuegung. Das ist fuers
  // Teilen entscheidend: socialShareWhatsApp() darf vor navigator.share() nicht
  // warten (sonst verfaellt auf Android die Nutzeraktivierung) und muss die
  // Bilder deshalb sofort aus dem Cache holen koennen.
  var SOC_IMG_CACHE={};   // url -> Image (fertig geladen)
  var SOC_IMG_TAINTED={}; // url -> true (Canvas wird durch dieses Bild "tainted")
  var SOC_IMG_FAILED={};  // url -> true (Laden fehlgeschlagen)
  var SOC_IMG_TRIES={};   // url -> Anzahl Ladeversuche
  var SOC_IMG_MAX_TRIES=3;

  // Bild zu einem Gericht - normalisierter Abgleich (siehe social.js).
  function socMtBild(name){
    if(typeof M.socMtBildFuer==='function') return M.socMtBildFuer(name);
    return (M._socMtBilder()||{})[name]||null;
  }

  // Ermittelt je Produkt die Bild-URL - gleiche Logik fuer Vorschau UND Teilen.
  function socialResolveImgMap(selected){
    var imgMap={};
    if(!window.dlFlagOn(getFeatureFlags(),'post_images',true))return imgMap;
    var _socMtBilder=M._socMtBilder()||{};var _socialKatalog=M._socialKatalog()||[];var _socFreeItems=M._socFreeItems()||[];
    selected.forEach(function(p){
      var url='';var pName=p.name||p.gericht||'';
      var mtHit=socMtBild(pName);
      if(mtHit&&mtHit.bild_url)url=mtHit.bild_url;
      if(!url){var katItem=_socialKatalog.find(function(k){return k.id===p.id;});if(katItem&&katItem.bild_url)url=katItem.bild_url;}
      if(!url&&p.bild_url)url=p.bild_url;
      if(!url){var freeItem=_socFreeItems.find(function(f){return f.id===p.id;});if(freeItem&&freeItem.bild_data)url=freeItem.bild_data;}
      if(url)imgMap[p.id]=url;
    });
    return imgMap;
  }
  // Baut die Map id->Image SYNCHRON aus dem Cache und meldet, welche Bilder noch
  // ausstehen (pending) bzw. dauerhaft fehlgeschlagen sind (failed).
  function socialImgsFromCache(imgMap){
    var loaded={},pending=[],failed=[];
    Object.keys(imgMap).forEach(function(id){
      var url=imgMap[id];
      if(SOC_IMG_CACHE[url]){loaded[id]=SOC_IMG_CACHE[url];if(SOC_IMG_TAINTED[url])loaded['_tainted']=true;}
      else if(SOC_IMG_FAILED[url])failed.push(id);
      else pending.push(id);
    });
    return {loaded:loaded,pending:pending,failed:failed};
  }

  // Laedt alle Bilder einer id->url-Map. Die zurueckgegebene Map `imgs` wird
  // SOFORT geliefert und waechst waehrend des Ladens weiter - dadurch hat ein
  // zwischendurch ausgeloestes Teilen wenigstens die bereits geladenen Bilder.
  function socLoadImgs(imgMap){
    var state=socialImgsFromCache(imgMap);
    var loadedImgs=state.loaded;
    var imgUrls=state.pending.map(function(id){return{id:id,url:imgMap[id]};});
    // Zuvor fehlgeschlagene Bilder erneut versuchen (typischerweise kurzzeitige
    // Netzprobleme). Nach SOC_IMG_MAX_TRIES wird endgueltig aufgegeben, damit
    // das Teilen nie dauerhaft blockiert.
    state.failed.forEach(function(id){var u=imgMap[id];if((SOC_IMG_TRIES[u]||0)<SOC_IMG_MAX_TRIES){delete SOC_IMG_FAILED[u];imgUrls.push({id:id,url:u});}});
    var promises=imgUrls.map(function(entry){return new Promise(function(resolve){
      function ok(img,tainted){SOC_IMG_CACHE[entry.url]=img;if(tainted)SOC_IMG_TAINTED[entry.url]=true;delete SOC_IMG_FAILED[entry.url];loadedImgs[entry.id]=img;if(tainted)loadedImgs['_tainted']=true;resolve();}
      function fail(){SOC_IMG_FAILED[entry.url]=true;console.warn('[Social] Bild konnte nicht geladen werden ('+(SOC_IMG_TRIES[entry.url]||0)+'. Versuch):',entry.url);resolve();}
      SOC_IMG_TRIES[entry.url]=(SOC_IMG_TRIES[entry.url]||0)+1;
      if(entry.url.indexOf('data:')===0){var img=new Image();img.onload=function(){ok(img);};img.onerror=fail;img.src=entry.url;return;}
      fetch(entry.url).then(function(r){return r.blob();}).then(function(blob){var objUrl=URL.createObjectURL(blob);var img=new Image();img.onload=function(){ok(img);};img.onerror=function(){URL.revokeObjectURL(objUrl);fail();};img.src=objUrl;})
      .catch(function(){var img=new Image();img.crossOrigin='anonymous';img.onload=function(){ok(img,true);};img.onerror=function(){var img2=new Image();img2.onload=function(){ok(img2,true);};img2.onerror=fail;img2.src=entry.url;};img.src=entry.url;});
    });});
    return {imgs:loadedImgs,ready:Promise.all(promises.concat([_socMealIconPromise]))};
  }

  // --- Preview generator ---
  window.socialGenPreview=async function(){
    if(window.dlFeatureFlagsReady)await window.dlFeatureFlagsReady;
    var canvas=document.getElementById('soc-post-canvas');if(!canvas)return;var ctx=canvas.getContext('2d');var W=600;var SCALE=2;
    canvas.style.display='none';var _mealC=document.getElementById('soc-post-canvas-meal');var _mealL=document.getElementById('soc-preview-label-meal');var _dailyL=document.getElementById('soc-preview-label-daily');if(_mealC)_mealC.style.display='none';if(_mealL)_mealL.style.display='none';if(_dailyL)_dailyL.style.display='none';
    var selected=socialGatherSelected();var titel=(document.getElementById('soc-post-titel').value||'').trim();var freitext=(document.getElementById('soc-post-text').value||'').trim();
    var imgMap=socialResolveImgMap(selected);
    var job=socLoadImgs(imgMap);
    var loadedImgs=job.imgs;
    window._socLoadedImgs=loadedImgs;
    return job.ready.then(function(){
      var mealCanvas=document.getElementById('soc-post-canvas-meal');var mealLabel=document.getElementById('soc-preview-label-meal');var dailyLabel=document.getElementById('soc-preview-label-daily');if(mealCanvas)mealCanvas.style.display='none';if(mealLabel)mealLabel.style.display='none';if(dailyLabel)dailyLabel.style.display='none';
      // Kompakt-Grafik (EIN Bild, ~4:5): identisch zu dem, was geteilt wird (WYSIWYG).
      if(selected.length>0){canvas.style.display='block';socialDrawCompact(canvas,canvas.getContext('2d'),540,selected,titel||'Heute im Dorfladen',loadedImgs,SCALE);}
      else{canvas.style.display='none';}
      window._socLoadedImgs=loadedImgs;
      if(typeof window.socPreviewFit==='function')window.socPreviewFit();
    });
  };

  // --- WhatsApp message builder ---
  function socialBuildWhatsAppMsg(selected){
    var hasMittagessen=selected.some(function(p){return (p.kategorie||'Sonstiges')==='Mittagessen';});
    if(hasMittagessen){
      var origin=window.location.origin||'';
      // Taeglich wechselnder Parameter: zwingt WhatsApp, die Link-Vorschau NEU zu
      // laden (statt die alte, gecachte grosse Bild-Karte zu zeigen). Die Seite
      // ignoriert den Parameter - der Link funktioniert normal. Da die Seite keine
      // og:*/twitter:*-Tags mehr hat, erscheint keine grosse Vorschau-Karte.
      var d=new Date();var stamp=''+d.getFullYear()+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0');
      return '\uD83D\uDC49 Mittagessen vorbestellen:\n'+origin+'/tagesinfo?d='+stamp;
    }
    return '';
  }

  function socialIsMobile(){return /Android|iPhone|iPad|iPod|webOS|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);}
  // Firefox fuer Android unterstuetzt KEIN Teilen von Dateien via Web-Share-API
  // (nur Text/Links). Bilder koennen daher nicht direkt an WhatsApp uebergeben werden.
  function socialIsFirefox(){return /Firefox|FxiOS/i.test(navigator.userAgent);}
  function socialFallbackDownloadFiles(files){files.forEach(function(f){var url=URL.createObjectURL(f);var a=document.createElement('a');a.href=url;a.download=f.name;document.body.appendChild(a);a.click();document.body.removeChild(a);setTimeout(function(){URL.revokeObjectURL(url);},2000);});socialStatus('soc-post-status','\u2705 '+files.length+' Poster heruntergeladen',true);}
  function socialShareViaDownload(files,msg){socialFallbackDownloadFiles(files);setTimeout(function(){window.open('https://wa.me/?text='+encodeURIComponent(msg||''),'_blank');},500);}
  function socialShareViaClipboard(files,msg){var blob=files[0];if(navigator.clipboard&&navigator.clipboard.write&&typeof ClipboardItem!=='undefined'){try{var item=new ClipboardItem({'image/png':blob});navigator.clipboard.write([item]).then(function(){socialStatus('soc-post-status','\u2705 Poster in Zwischenablage!',true);}).catch(function(){socialShareViaDownload(files,msg);});}catch(e){socialShareViaDownload(files,msg);}}else{socialShareViaDownload(files,msg);}setTimeout(function(){window.open('https://wa.me/?text='+encodeURIComponent(msg||''),'_blank');},300);}
  // Text zuverlässig in die Zwischenablage kopieren (mit execCommand-Fallback)
  function socialCopyTextFallback(text){try{var ta=document.createElement('textarea');ta.value=text;ta.style.position='fixed';ta.style.top='-1000px';ta.style.opacity='0';document.body.appendChild(ta);ta.focus();ta.select();var ok=document.execCommand('copy');document.body.removeChild(ta);return ok;}catch(e){return false;}}
  function socialCopyText(text){return new Promise(function(resolve){if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(text).then(function(){resolve(true);},function(){resolve(socialCopyTextFallback(text));});}else{resolve(socialCopyTextFallback(text));}});}
  function socialShareFiles(files,msg,hasMt){
    var isMobile=socialIsMobile();
    // Alle Bilder als Serie teilen; falls das nicht unterstuetzt wird, das erste Bild.
    var shareSet=files,canShareFiles=false;
    if(navigator.share&&navigator.canShare){
      try{canShareFiles=navigator.canShare({files:files});}catch(e){}
      if(!canShareFiles){try{if(navigator.canShare({files:[files[0]]})){shareSet=[files[0]];canShareFiles=true;}}catch(e){}}
    }
    // WICHTIG: KEIN navigator.clipboard.writeText() VOR navigator.share() aufrufen!
    // Auf Android verbraucht der Clipboard-Schreibzugriff die transiente Nutzeraktivierung,
    // wodurch navigator.share() mit NotAllowedError fehlschlaegt und die App in den
    // Download-Fallback faellt (Bild wird nicht geteilt, nur Text via wa.me). Der Text wird
    // ueber shareData.text uebergeben und erst NACH erfolgreichem Teilen als Backup kopiert.
    // Bevorzugt: natives Teilen mit Datei (oeffnet die System-Auswahl inkl. WhatsApp) - Mobil UND Desktop.
    if(canShareFiles){
      // In Build-Reihenfolge teilen: WhatsApp zeigt die Serie in Sende-Reihenfolge
      // (oben = zuerst gesendet). Reihenfolge: Artikel (mit Kopf) -> Mittagessen.
      // Bei MEHREREN Bildern eine Dummy-Caption ("-") mitgeben: dadurch stellt
      // WhatsApp die Bilder EINZELN dar (statt sie zu einer Galerie/Album
      // zusammenzufassen). Der echte Bestell-Link wird NICHT als Caption gesetzt
      // (wuerde sonst unter jedem Bild stehen), sondern in die Zwischenablage
      // kopiert und als eigene Nachricht eingefuegt. Bei EINEM Bild darf der
      // Link direkt als Caption mitgehen.
      var singleImg=shareSet.length===1;
      var shareFiles=shareSet;
      var shareData={files:shareFiles};
      // Bestell-Link nur auf MOBILE als Text/Caption mitgeben. Am DESKTOP nicht -
      // dort wird mit Strg-V gearbeitet, der Link kommt nur in die Zwischenablage
      // (sonst erscheint er als eigene Nachricht oben im Chat).
      if(singleImg){ if(msg&&isMobile)shareData.text=msg; }
      else { shareData.text='-'; }
      // Bestell-Link SYNCHRON vor navigator.share() in die Zwischenablage schreiben
      // (fire-and-forget, KEIN await): So bleibt die Nutzer-Aktivierung fuer share()
      // erhalten UND das Clipboard enthaelt den vollstaendigen Text inkl.
      // "Mittagessen vorbestellen". Wuerde writeText erst NACH share() im .then()
      // laufen, ist die Aktivierung auf Android verbraucht -> nur die URL bliebe.
      // Ausnahme: Mobile + Einzelbild -> Link geht bereits als Caption mit.
      if(msg&&!(singleImg&&isMobile)){try{if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(msg).catch(function(){});}}catch(e){}}
      navigator.share(shareData).then(function(){
        if(msg){try{if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(msg).catch(function(){});}}catch(e){}}
        socialStatus('soc-post-status', singleImg?(msg?(isMobile?'\u2705 Geteilt \u00B7 Bestell-Link angeh\u00e4ngt':'\u2705 Bild geteilt \u00B7 Bestell-Link ist in der Zwischenablage (Strg-V)'):'\u2705 Bild geteilt!'):(msg?'\u2705 Bilder einzeln geteilt \u00B7 Bestell-Text (mit Link) ist kopiert \u2013 als eigene Nachricht einf\u00fcgen (langes Tippen \u2192 Einf\u00fcgen)':'\u2705 Bilder einzeln geteilt!'),true);
      }).catch(function(err){
        if(err.name==='AbortError')return;
        // Mehrfach-Datei-Teilen fehlgeschlagen -> mit EINEM Bild erneut versuchen
        // (manche Android/WhatsApp-Versionen lehnen mehrere Dateien ab). So wird zumindest
        // ein Bild via WhatsApp geteilt statt in den Download-Dialog zu fallen.
        if(shareFiles.length>1){
          var oneData={files:[files[0]]};
          navigator.share(oneData).then(function(){
            if(msg){try{if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(msg).catch(function(){});}}catch(e){}}
            socialStatus('soc-post-status', msg?'\u2705 Bild geteilt \u00B7 Bestell-Link ist kopiert \u2013 im Chat einf\u00fcgen':'\u2705 Bild geteilt',true);
          }).catch(function(err2){
            if(err2.name==='AbortError')return;
            if(isMobile){socialShareViaClipboard(files,msg);}
            else{socialFallbackDownloadFiles(files);window.open('https://wa.me/?text='+encodeURIComponent(msg||''),'_blank');}
          });
          return;
        }
        if(isMobile){socialShareViaClipboard(files,msg);}
        else{socialFallbackDownloadFiles(files);window.open('https://wa.me/?text='+encodeURIComponent(msg||''),'_blank');}
      });
      socialStatus('soc-post-status','Wird geteilt\u2026',true);
      return;
    }
    // Kein natives Teilen mit Datei verfuegbar (z.B. Firefox fuer Android):
    if(isMobile){
      if(socialIsFirefox()){
        // Firefox Android kann keine Dateien teilen -> Bilder speichern, WhatsApp mit
        // Text/Link oeffnen und klar anleiten, die Bilder aus der Galerie anzuhaengen.
        if(msg){try{if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(msg).catch(function(){});}}catch(e){}}
        socialFallbackDownloadFiles(files);
        socialStatus('soc-post-status','\u2705 '+files.length+' Bild(er) gespeichert \u00B7 WhatsApp \u00f6ffnet \u2013 \u00fcber \uD83D\uDCCE die Bilder aus der Galerie anh\u00e4ngen. Tipp: In Chrome werden die Bilder direkt geteilt.',true);
        setTimeout(function(){window.open('https://wa.me/?text='+encodeURIComponent(msg||''),'_blank');},400);
        return;
      }
      socialShareViaClipboard(files,msg);return;
    }
    // Desktop-Browser ohne Web-Share: Poster herunterladen, dann WhatsApp Web OHNE
    // vorgefuellten Text oeffnen. Der Bestell-Link wird NICHT als Nachricht mitgegeben
    // (wuerde sonst oben im Chat als Text-Nachricht erscheinen), sondern nur in die
    // Zwischenablage kopiert - am Desktop wird ohnehin mit Strg-V gearbeitet.
    if(msg){socialCopyText(msg);}
    socialFallbackDownloadFiles(files);
    socialStatus('soc-post-status', msg?'\u2705 Poster gespeichert \u00B7 WhatsApp wird ge\u00f6ffnet \u2013 Poster anh\u00e4ngen (\uD83D\uDCCE). Bestell-Link ist in der Zwischenablage (Strg-V)':'\u2705 Poster gespeichert \u00B7 WhatsApp wird ge\u00f6ffnet \u2013 bitte Poster anh\u00e4ngen',true);
    window.open('https://web.whatsapp.com/','_blank');
  }

  function canvasToFiles(canvases,selected,titel,freitext){
    var files=[];
    canvases.forEach(function(c){
      var dataUrl;try{dataUrl=c.canvas.toDataURL('image/png');}catch(e){var cc=document.createElement('canvas');var cx=cc.getContext('2d');var mtI=selected.filter(function(p){return p.kategorie==='Mittagessen';});var otherI=selected.filter(function(p){return p.kategorie!=='Mittagessen';});if(mtI.length>0&&otherI.length>0){var tM=document.createElement('canvas');socialDrawMealPosterAuto(tM,tM.getContext('2d'),600,mtI,{},2,{titel:titel,freitext:freitext});var tD=document.createElement('canvas');socialDrawPoster(tD,tD.getContext('2d'),600,otherI,titel,freitext,{},2,true,true);cc.width=1200;cc.height=tM.height+tD.height;cx.drawImage(tM,0,0);cx.drawImage(tD,0,tM.height);}else if(mtI.length>0){socialDrawMealPosterAuto(cc,cx,600,mtI,{},2,{titel:titel,freitext:freitext});}else{socialDrawPoster(cc,cx,600,otherI,titel,freitext,{},2);}dataUrl=cc.toDataURL('image/png');}
      if(dataUrl){var parts=dataUrl.split(',');var mime=parts[0].match(/:(.*?);/)[1];var bstr=atob(parts[1]);var u8=new Uint8Array(bstr.length);for(var i=0;i<bstr.length;i++)u8[i]=bstr.charCodeAt(i);files.push(new File([new Blob([u8],{type:mime})],c.name,{type:'image/png'}));}
    });return files;
  }

  // ── WhatsApp-Aufteilung: Post in mehrere Bilder (max. ~4:5) aufteilen ──
  // WhatsApp beschneidet die Chat-Vorschau bei hohen Bildern (~4:5). Daher wird
  // der Post in mehrere Seiten aufgeteilt, jede bleibt unter dem Grenz-Verhaeltnis
  // und wird als Bild-Serie geteilt. So kommen alle Infos vollstaendig an.
  var SOC_PAGE_W=720, SOC_PAGE_MAXH=750, SOC_PAGE_RESERVE=100;

  // Teilt items so in Bloecke, dass jeder gerendert <= (maxH-reserve) hoch ist.
  function socialChunkItems(items,renderSub,maxH,reserve,SCALE){
    var eff=maxH-(reserve||0),chunks=[],i=0;
    while(i<items.length){
      var best=1;
      for(var count=1;count<=items.length-i;count++){
        var cv=renderSub(items.slice(i,i+count));
        if(cv.height/SCALE<=eff){best=count;}else{break;}
      }
      chunks.push(items.slice(i,i+best));i+=best;
    }
    return chunks;
  }

  // Baut die Seiten-Canvases (jede <= ~4:5). Reihenfolge: Artikel zuerst (mit
  // grossem Kopf), Mittagessen zuletzt. Der Bestell-Link folgt als Text am Ende.
  function socialBuildPages(selected,titel,freitext,loadedImgs,SCALE){
    SCALE=SCALE||2;var W=SOC_PAGE_W,maxH=SOC_PAGE_MAXH,reserve=SOC_PAGE_RESERVE;
    var mt=selected.filter(function(p){return p.kategorie==='Mittagessen';});
    var others=selected.filter(function(p){return p.kategorie!=='Mittagessen';});
    var blocks=[];
    // 1) Artikel zuerst (nach Kategorie gruppiert)
    var seen={},order=[];others.forEach(function(p){var c=p.kategorie||'Sonstiges';if(!seen[c]){seen[c]=[];order.push(c);}seen[c].push(p);});
    order.forEach(function(c){
      var achunks=socialChunkItems(seen[c],function(sub){var cv=document.createElement('canvas');socialDrawPoster(cv,cv.getContext('2d'),W,sub,titel,freitext,loadedImgs,SCALE,true,true);return cv;},maxH,reserve,SCALE);
      achunks.forEach(function(sub){blocks.push({kind:'cat',cat:c,items:sub});});
    });
    // 2) Mittagessen zuletzt
    if(mt.length){
      var mchunks=socialChunkItems(mt,function(sub){var cv=document.createElement('canvas');socialDrawMealPosterAuto(cv,cv.getContext('2d'),W,sub,loadedImgs,SCALE);return cv;},maxH,reserve,SCALE);
      mchunks.forEach(function(sub){blocks.push({kind:'meal',items:sub});});
    }
    if(!blocks.length)return [];
    // Bloecke rendern (erster Block erhaelt den grossen gruenen Kopf)
    var rendered=blocks.map(function(b,i){
      var withHeader=(i===0),cv=document.createElement('canvas');
      if(b.kind==='meal'){socialDrawMealPosterAuto(cv,cv.getContext('2d'),W,b.items,loadedImgs,SCALE,withHeader?{titel:titel,freitext:freitext}:null);}
      else{socialDrawPoster(cv,cv.getContext('2d'),W,b.items,titel,freitext,loadedImgs,SCALE,true,!withHeader);}
      return {cv:cv,h:cv.height/SCALE};
    });
    // Bloecke auf Seiten packen (<= maxH)
    var pages=[],cur=[],curH=0;
    rendered.forEach(function(r){if(cur.length&&curH+r.h>maxH){pages.push(cur);cur=[];curH=0;}cur.push(r);curH+=r.h;});
    if(cur.length)pages.push(cur);
    var total=pages.length;
    return pages.map(function(secs,pi){return socialComposePage(secs,pi+1,total,W,SCALE);});
  }

  // Stapelt die Bloecke einer Seite zu einem Canvas + kleine Seiten-Nummer (oben rechts).
  function socialComposePage(secs,pageNo,total,W,SCALE){
    var dw=W*SCALE;
    var bodyDev=secs.reduce(function(a,s){return a+s.cv.height;},0);
    var pc=document.createElement('canvas');pc.width=dw;pc.height=bodyDev;
    var x=pc.getContext('2d');
    x.fillStyle='#faf9f6';x.fillRect(0,0,dw,pc.height);
    var y=0;secs.forEach(function(s){x.drawImage(s.cv,0,y);y+=s.cv.height;});
    // Kleine Seiten-Nummer "n/N" als dezentes Badge oben rechts (nur bei mehreren
    // Bildern). WhatsApp kann die Reihenfolge bei 4+ Einzelbildern umsortieren -
    // die Nummer macht die richtige Reihenfolge fuer den Empfaenger erkennbar.
    if(total>1){
      x.save();
      var fs=Math.round(15*SCALE);
      x.font='bold '+fs+'px "Segoe UI",system-ui,sans-serif';
      var label=pageNo+'/'+total;
      var padX=Math.round(9*SCALE),padY=Math.round(5*SCALE);
      var tw=x.measureText(label).width;
      var bw=tw+padX*2,bh=fs+padY*2;
      var m=Math.round(10*SCALE);
      var bx=dw-bw-m,by=m,r=Math.round(7*SCALE);
      x.beginPath();x.moveTo(bx+r,by);x.arcTo(bx+bw,by,bx+bw,by+bh,r);x.arcTo(bx+bw,by+bh,bx,by+bh,r);x.arcTo(bx,by+bh,bx,by,r);x.arcTo(bx,by,bx+bw,by,r);x.closePath();
      x.fillStyle='rgba(255,255,255,0.92)';x.fill();
      x.strokeStyle='#2e7d4f';x.lineWidth=Math.max(1,Math.round(1.5*SCALE));x.stroke();
      x.fillStyle='#2e7d4f';x.textAlign='center';x.textBaseline='middle';
      x.fillText(label,bx+bw/2,by+bh/2+1);
      x.restore();
    }
    return pc;
  }

  function socialCanvasToFile(cv,name){var dataUrl=cv.toDataURL('image/png');var parts=dataUrl.split(',');var mime=parts[0].match(/:(.*?);/)[1];var bstr=atob(parts[1]);var u8=new Uint8Array(bstr.length);for(var i=0;i<bstr.length;i++)u8[i]=bstr.charCodeAt(i);return new File([new Blob([u8],{type:mime})],name,{type:'image/png'});}
  function socialPagesToFiles(pages){var now=new Date();var ds=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');return pages.map(function(cv,i){var pageNum=pages.length>1?('-'+String(i+1).padStart(String(pages.length).length,'0')):'';return socialCanvasToFile(cv,'dorfladen-'+ds+pageNum+'.png');});}
  M.socialBuildPages=socialBuildPages;

  // WhatsApp-Teilen: EINE Kompakt-Grafik (~4:5) mit bis zu 3 Kacheln. Passt
  // vollstaendig in WhatsApps Vorschau -> kein Aufteilen, kein Umsortieren.
  // Bestell-Link (nur bei Mittagessen): auf MOBILE direkt als Bild-Caption,
  // am DESKTOP in die Zwischenablage (Strg-V).
  window.socialShareWhatsApp=function(){
    try{
    var titel=(document.getElementById('soc-post-titel').value||'').trim()||'Heute im Dorfladen';var selected=socialGatherSelected();
    if(!selected.length){socialStatus('soc-post-status','Bitte Produkte ausw\u00e4hlen',false);return;}
    var msg=socialBuildWhatsAppMsg(selected);var hasMt=selected.some(function(p){return p.kategorie==='Mittagessen';});
    // WICHTIG: Datei SYNCHRON aus den bereits (per Vorschau) geladenen Bildern erzeugen.
    // KEIN await auf socialGenPreview() vor navigator.share() - sonst verfaellt auf Android
    // die transiente Nutzeraktivierung und navigator.share() schlaegt mit NotAllowedError fehl.
    var loaded=window._socLoadedImgs||{};
    // Sind fuer die aktuelle Auswahl noch Bilder unterwegs? Dann NICHT teilen -
    // sonst landen Emoji-Platzhalter im Post, obwohl Fotos existieren. Die
    // Pruefung ist rein synchron (Cache-Lookup), die Nutzeraktivierung bleibt
    // also erhalten; der Nutzer tippt nach dem Nachladen einfach erneut.
    var _imgState=socialImgsFromCache(socialResolveImgMap(selected));
    if(_imgState.pending.length){
      socialStatus('soc-post-status','\u23F3 Bilder werden noch geladen \u2013 bitte gleich nochmal auf \u201eTeilen\u201c tippen',true);
      try{var _p=socialGenPreview();if(_p&&_p.then)_p.then(function(){socialStatus('soc-post-status','\u2705 Bilder geladen \u2013 jetzt auf \u201eTeilen\u201c tippen',true);});}catch(e){}
      return;
    }
    loaded=_imgState.loaded;
    // Gescheiterte Bilder waren bisher nur eine Konsolenwarnung - im Laden hat
    // die niemand offen, der Post ging ohne Fotos raus. Jetzt wird beim ersten
    // Anlauf sichtbar gewarnt und neu geladen; tippt der Nutzer erneut, wird
    // bewusst ohne diese Bilder geteilt (kein Sackgassen-Zustand).
    if(_imgState.failed.length){
      var _fKey=_imgState.failed.slice().sort().join('|');
      if(window._socShareOhneBild!==_fKey){
        window._socShareOhneBild=_fKey;
        socialStatus('soc-post-status','\u26a0\ufe0f '+_imgState.failed.length+' Bild(er) konnten nicht geladen werden \u2013 versuche erneut. Nochmal auf \u201eTeilen\u201c tippen teilt ohne diese Bilder.',false);
        try{var _rt=socialGenPreview();if(_rt&&_rt.then)_rt.then(function(){
          var _s2=socialImgsFromCache(socialResolveImgMap(selected));
          if(!_s2.failed.length&&!_s2.pending.length){window._socShareOhneBild=null;socialStatus('soc-post-status','\u2705 Bilder geladen \u2013 jetzt auf \u201eTeilen\u201c tippen',true);}
        });}catch(e){}
        return;
      }
      console.warn('[Social] '+_imgState.failed.length+' Bild(er) nicht ladbar - Platzhalter wird verwendet');
    }else{window._socShareOhneBild=null;}
    var cv=document.createElement('canvas');
    try{socialDrawCompact(cv,cv.getContext('2d'),540,selected,titel,loaded,2);}
    catch(e){try{socialDrawCompact(cv,cv.getContext('2d'),540,selected,titel,{},2);}catch(e2){socialStatus('soc-post-status','Poster-Export fehlgeschlagen',false);return;}}
    var now=new Date();var ds=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');
    var files=[socialCanvasToFile(cv,'dorfladen-'+ds+'.png')];
    socialSavePost(titel,'',selected);
    socialShareFiles(files,msg,hasMt);
    }catch(e){console.error('[Social] WhatsApp share error:',e);socialStatus('soc-post-status','Fehler: '+e.message,false);}
  };

  // --- Instagram Share ---
  window.socialShareInstagram=function(){
    var titel=(document.getElementById('soc-post-titel').value||'').trim()||'Heute im Dorfladen';var freitext=(document.getElementById('soc-post-text').value||'').trim();var selected=socialGatherSelected();
    socialStatus('soc-post-status','Poster wird erstellt...',true);
    var genPromise=socialGenPreview()||Promise.resolve();
    genPromise.then(function(){var canvas=document.getElementById('soc-post-canvas');if(!canvas){socialStatus('soc-post-status','Kein Poster vorhanden',false);return;}
      if(navigator.share){canvas.toBlob(function(blob){if(!blob){socialIgFallback();return;}var file=new File([blob],'dorfladen-post.png',{type:'image/png'});try{if(navigator.canShare&&navigator.canShare({files:[file]})){navigator.share({files:[file]}).then(function(){socialStatus('soc-post-status','\u2705 Geteilt!',true);}).catch(function(err){if(err.name!=='AbortError')socialIgFallback();});return;}}catch(e){}socialIgFallback();},'image/png');}else{socialIgFallback();}});
    socialSavePost(titel,freitext,selected);
  };
  function socialIgFallback(){var canvas=document.getElementById('soc-post-canvas');if(!canvas)return;canvas.toBlob(function(blob){if(blob&&navigator.clipboard&&navigator.clipboard.write){var item=new ClipboardItem({'image/png':blob});navigator.clipboard.write([item]).then(function(){socialStatus('soc-post-status','\u2705 Poster in Zwischenablage!',true);}).catch(function(){socialDownloadPoster();socialStatus('soc-post-status','\u2705 Bild heruntergeladen',true);});}else{socialDownloadPoster();socialStatus('soc-post-status','\u2705 Bild heruntergeladen',true);}},'image/png');}

  // --- Download poster ---
  window.socialDownloadPoster=function(){var now=new Date();var dateStr=now.getFullYear()+'-'+(now.getMonth()+1)+'-'+now.getDate();var mealCanvas=document.getElementById('soc-post-canvas-meal');if(mealCanvas&&mealCanvas.style.display!=='none'&&mealCanvas.width>0){var ml=document.createElement('a');ml.download='dorfladen-mittagessen-'+dateStr+'.png';ml.href=mealCanvas.toDataURL('image/png');ml.click();}var canvas=document.getElementById('soc-post-canvas');if(canvas&&canvas.style.display!=='none'&&canvas.width>0){var link=document.createElement('a');link.download='dorfladen-post-'+dateStr+'.png';link.href=canvas.toDataURL('image/png');setTimeout(function(){link.click();},200);}};

  // --- Ziel-Datum berechnen (heute oder morgen) ---
  function socialGetZielDatum(){
    if(window._socSelectedDay==='morgen'){
      var d=new Date(Date.now()+86400000);
      return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
    }
    return '';
  }

  // Tagesinfo-Bestueckung: Checkbox 'soc-tagesinfo' (Default AN). Ist sie
  // abgewaehlt (Test-Modus), wird der Post NICHT auf der oeffentlichen
  // /tagesinfo-Seite angezeigt (tagesinfo_hidden=true), bleibt aber unter
  // 'Posts & Entwuerfe' sichtbar und teilbar.
  function socialTagesinfoHidden(){
    var cb=document.getElementById('soc-tagesinfo');
    if(!cb) return false; // kein Toggle => Standardverhalten (sichtbar)
    return !cb.checked;
  }

  // Baut ein schlankes Item-Objekt fuer den Speicher-/Veroeffentlichen-Request.
  // WICHTIG: Base64-Bilder NUR fuer Freitext-Artikel (id beginnt mit 'free-')
  // mitschicken. Katalog- und Mittagstisch-Bilder werden serverseitig (Tagesinfo)
  // per Artikelname neu aufgeloest – wuerde man ihr Base64 mitsenden, wird der
  // Request riesig und die Plattform lehnt ihn mit HTTP 413 ab.
  function socItemForPayload(p){
    var o={id:p.id,name:p.name,kategorie:p.kategorie,preis:p.preis};
    if(p.ab_uhr)o.ab_uhr=p.ab_uhr;
    if(p.bild_datei)o.bild_datei=p.bild_datei;
    var b=p.bild_url||'';
    if(b){
      if(b.indexOf('data:')===0){
        if(String(p.id||'').indexOf('free-')===0)o.bild_url=b; // nur Freitext: Bild wird hochgeladen
        // sonst: Base64 weglassen -> Server loest per Name auf
      }else{
        o.bild_url=b; // echte (kleine) URL -> unproblematisch
      }
    }
    return o;
  }

  // --- Save post ---
  function socialSavePost(titel,freitext,items){
    var body={titel:titel,freitext:freitext,items:items.map(socItemForPayload)};
    var zd=socialGetZielDatum();if(zd)body.ziel_datum=zd;
    var nb=document.getElementById('soc-notify');body.notify=!!(nb&&nb.checked);
    body.tagesinfo_hidden=socialTagesinfoHidden();
    var hidden=body.tagesinfo_hidden;
    // keepalive: Beim WhatsApp-Teilen wird die Seite in den Hintergrund gedraengt
    // (WhatsApp uebernimmt den Fokus). Ohne keepalive bricht der Browser den noch
    // laufenden Speicher-Request ab -> der Post wird still NICHT gespeichert.
    var _opt={method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)};
    try{ if(_opt.body.length<60000) _opt.keepalive=true; }catch(_e){}
    fetch(API+'/social-post',_opt)
      .then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.json();})
      .then(function(res){
        if(res&&res.success===false)throw new Error(res.error||'Speichern fehlgeschlagen');
        socialStatus('soc-post-status',hidden?'✅ Grafik geteilt · Post gespeichert (Test-Modus – nicht auf der Tagesinfo)':'✅ Grafik geteilt · Post gespeichert – erscheint unter „Posts & Entwürfe" und auf der Tagesinfo',true);
        if(typeof socialLoadTodayPosts==='function')socialLoadTodayPosts();
      })
      .catch(function(e){
        socialStatus('soc-post-status','⚠️ Grafik geteilt, aber Speichern fehlgeschlagen ('+(e&&e.message?e.message:'Netzwerk')+'). Bitte „Tagesinfo veröffentlichen" nutzen, damit der Post erhalten bleibt.',false);
      });
    if(nb)nb.checked=false;
  }

  // --- Publish as Tagesinfo only (no WhatsApp/Instagram) ---
  window.socialPublishTagesinfo=function(){
    var selected=socialGatherSelected();
    var titel=(document.getElementById('soc-post-titel')||{}).value||'';
    var freitext=(document.getElementById('soc-post-text')||{}).value||'';
    if(!selected.length&&!freitext.trim()){socialStatus('soc-post-status','Bitte mindestens ein Produkt auswählen oder Freitext eingeben',false);return;}
    // Button-Feedback: Spinner + deaktivieren
    var btns=document.querySelectorAll('button[onclick="socialPublishTagesinfo()"]');
    btns.forEach(function(b){b.disabled=true;b._origHtml=b.innerHTML;b.innerHTML='<span style="display:inline-block;width:16px;height:16px;border:2px solid #16a34a;border-top-color:transparent;border-radius:50%;animation:socSpin 0.6s linear infinite;vertical-align:middle;margin-right:6px"></span> Wird veröffentlicht…';b.style.opacity='0.7';b.style.cursor='wait';});
    // CSS-Animation für Spinner (einmalig einfügen)
    if(!document.getElementById('soc-spin-css')){var st=document.createElement('style');st.id='soc-spin-css';st.textContent='@keyframes socSpin{to{transform:rotate(360deg)}}';document.head.appendChild(st);}
    socialStatus('soc-post-status','⏳ Wird veröffentlicht…',true);
    var body={titel:titel,freitext:freitext,items:selected.map(socItemForPayload)};var zd=socialGetZielDatum();if(zd)body.ziel_datum=zd;var nb=document.getElementById('soc-notify');body.notify=!!(nb&&nb.checked);body.tagesinfo_hidden=socialTagesinfoHidden();if(nb)nb.checked=false;
    fetch(API+'/social-post',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
    .then(function(r){if(!r.ok)throw new Error('Fehler ('+r.status+')');return r.json();})
    .then(function(){
      var hidden=body.tagesinfo_hidden;var msg=hidden?'✅ Test-Post gespeichert – NICHT auf der Tagesinfo veröffentlicht (Test-Modus)':(zd?'✅ Tagesinfo für morgen geplant – erscheint ab heute Abend auf der Homepage':'✅ Tagesinfo veröffentlicht – erscheint auf der Homepage');socialStatus('soc-post-status',msg,true);
      btns.forEach(function(b){b.innerHTML='<span style="vertical-align:middle;margin-right:6px">✅</span> '+(hidden?'Test gespeichert':'Veröffentlicht!');b.style.opacity='1';b.style.background='#dcfce7';b.style.borderColor='#16a34a';b.style.color='#166534';});
      setTimeout(function(){btns.forEach(function(b){b.disabled=false;b.innerHTML=b._origHtml;b.style.opacity='';b.style.cursor='';b.style.background='';b.style.borderColor='';b.style.color='';});},3000);
      if(typeof socialLoadTodayPosts==='function') socialLoadTodayPosts();
    })
    .catch(function(e){
      socialStatus('soc-post-status','❌ '+e.message,false);
      btns.forEach(function(b){b.disabled=false;b.innerHTML=b._origHtml;b.style.opacity='';b.style.cursor='';b.style.background='';b.style.borderColor='';b.style.color='';});
    });
  };

  // --- Entwurf bearbeiten (in Wizard laden) ---
  var _socEditingDraftId=null;
  window.socialGetEditingDraftId=function(){return _socEditingDraftId;};
  window.socialClearEditingDraft=function(){_socEditingDraftId=null;var badge=document.getElementById('soc-editing-badge');if(badge)badge.style.display='none';};
  window.socialEditDraft=function(postId){
    socialStatus('soc-post-status','\u23F3 Entwurf wird geladen\u2026',true);
    fetch(API+'/social-post').then(function(r){return r.json();}).then(function(res){
      var all=res.posts||res.items||[];
      var post=all.find(function(p){return p.id===postId;});
      if(!post){socialStatus('soc-post-status','\u274C Entwurf nicht gefunden',false);return;}
      _socEditingDraftId=postId;
      // Fill titel
      var titelEl=document.getElementById('soc-post-titel');
      if(titelEl){
        if(titelEl.tagName==='SELECT'&&titelEl.options){
          var found=false;
          for(var i=0;i<titelEl.options.length;i++){if(titelEl.options[i].value===post.titel){titelEl.selectedIndex=i;found=true;break;}}
          if(!found&&titelEl.options.length>0) titelEl.selectedIndex=0;
        }else{
          titelEl.value=post.titel||'';
        }
      }
      // Fill freitext
      var textEl=document.getElementById('soc-post-text');
      if(textEl) textEl.value=post.freitext||post.text||'';
      // Rebuild post items and select matching products
      if(typeof M.socialBuildPostItems==='function') M.socialBuildPostItems();
      var draftItems=post.items||[];
      // Check catalog checkboxes
      setTimeout(function(){
        draftItems.forEach(function(di){
          // Try catalog checkbox
          var cb=document.querySelector('.soc-post-cb[value="'+di.id+'"]');
          if(cb&&!cb.checked){cb.checked=true;}
          // Try meal checkbox
          var wp=document.querySelector('.soc-post-wp[data-name="'+(di.name||'').replace(/"/g,'\\"')+'"]');
          if(wp&&!wp.checked){wp.checked=true;}
        });
        if(typeof window.socialPickUpdate==='function') window.socialPickUpdate();
        // Show editing badge
        var badge=document.getElementById('soc-editing-badge');
        if(!badge){
          var step4hdr=document.querySelector('#soc-step-4 .k-order-hdr');
          if(step4hdr){
            badge=document.createElement('span');
            badge.id='soc-editing-badge';
            badge.style.cssText='font-size:10px;background:#fef3c7;color:#92400e;padding:2px 8px;border-radius:8px;font-weight:600;margin-left:8px;cursor:pointer';
            badge.title='Klicken um Bearbeitung abzubrechen';
            badge.onclick=function(e){e.stopPropagation();window.socialClearEditingDraft();socialStatus('soc-post-status','Bearbeitung abgebrochen',true);};
            step4hdr.appendChild(badge);
          }
        }
        if(badge){badge.style.display='inline';badge.textContent='\u270F Bearbeite Entwurf';}
        socialStatus('soc-post-status','\u2705 Entwurf geladen \u2013 bearbeiten und erneut parken oder senden',true);
        // Switch to Erfassen tab on desktop
        if(typeof window.socDeskTab==='function') window.socDeskTab('edit');
        // Scroll to top of social panel
        var panel=document.getElementById('panel-social');
        if(panel) panel.scrollTop=0;
      },200);
    }).catch(function(e){socialStatus('soc-post-status','\u274C '+e.message,false);});
  };

  // --- Als Entwurf speichern ---
  window.socialSaveDraft=function(){
    var selected=socialGatherSelected();
    var titel=(document.getElementById('soc-post-titel')||{}).value||'';
    var freitext=(document.getElementById('soc-post-text')||{}).value||'';
    if(!selected.length&&!freitext.trim()){socialStatus('soc-post-status','Bitte mindestens ein Produkt oder Freitext eingeben',false);return;}
    if(!document.getElementById('soc-spin-css')){var st=document.createElement('style');st.id='soc-spin-css';st.textContent='@keyframes socSpin{to{transform:rotate(360deg)}}';document.head.appendChild(st);}
    var isEdit=!!_socEditingDraftId;
    socialStatus('soc-post-status','\u23F3 Entwurf wird '+(isEdit?'aktualisiert':'gespeichert')+'\u2026',true);
    var body={titel:titel,freitext:freitext,status:'entwurf',items:selected.map(socItemForPayload)};
    var method='POST';
    if(isEdit){body.id=_socEditingDraftId;body._action='patch';}
    else{var zd=socialGetZielDatum();if(zd)body.ziel_datum=zd;}
    fetch(API+'/social-post',{method:method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
    .then(function(r){if(!r.ok)throw new Error('Fehler ('+r.status+')');return r.json();})
    .then(function(){_socEditingDraftId=null;var badge=document.getElementById('soc-editing-badge');if(badge)badge.style.display='none';socialStatus('soc-post-status','\u2705 Entwurf '+(isEdit?'aktualisiert':'gespeichert')+' \u2013 kann sp\u00e4ter ver\u00f6ffentlicht werden',true);if(typeof socialLoadTodayPosts==='function')socialLoadTodayPosts();})
    .catch(function(e){socialStatus('soc-post-status','\u274C '+e.message,false);});
  };

  // --- Entwurf veröffentlichen ---
  window.socialPublishDraft=function(postId){
    socialStatus('soc-post-status','\u23F3 Wird ver\u00f6ffentlicht\u2026',true);
    fetch(API+'/social-post',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({_action:'patch',id:postId,status:'veroeffentlicht'})})
    .then(function(r){if(!r.ok)throw new Error('Fehler ('+r.status+')');return r.json();})
    .then(function(){socialStatus('soc-post-status','\u2705 Ver\u00f6ffentlicht!',true);if(typeof socialLoadTodayPosts==='function')socialLoadTodayPosts();})
    .catch(function(e){socialStatus('soc-post-status','\u274C '+e.message,false);});
  };

  // --- Entwurf löschen ---
  window.socialDeletePost=function(postId){
    dlConfirm({icon:'🗑️',title:'Post löschen?',msg:'Der Post wird unwiderruflich gelöscht.',ok:'Löschen',cancel:'Abbrechen',color:'#dc2626'},function(){
      socialStatus('soc-post-status','\u23F3 Wird gel\u00f6scht\u2026',true);
      fetch(API+'/social-post',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({_action:'delete',id:postId})})
      .then(function(r){if(!r.ok)throw new Error('Fehler ('+r.status+')');return r.json();})
      .then(function(){socialStatus('soc-post-status','\u2705 Gel\u00f6scht',true);if(typeof socialLoadTodayPosts==='function')socialLoadTodayPosts();})
      .catch(function(e){socialStatus('soc-post-status','\u274C '+e.message,false);});
    });
  };

  // --- Post (erneut) als Tagesinfo-Push senden ---
  window.socialRepush=function(postId,btn){
    var doPush=function(){
      var _orig=btn?btn.innerHTML:'';
      if(btn){btn.disabled=true;btn.style.opacity='.6';btn.innerHTML='\u23F3 Sende\u2026';}
      fetch(API+'/social-post',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({_action:'push',id:postId})})
        .then(function(r){if(!r.ok)throw new Error('Fehler ('+r.status+')');return r.json();})
        .then(function(res){
          var sent=(typeof res.sent==='number')?res.sent:null;
          var msg=sent!==null?('\u2705 Push gesendet ('+sent+' Empf\u00e4nger'+(res.failed?', '+res.failed+' fehlgeschlagen':'')+')'):'\u2705 Push ausgel\u00f6st';
          socialStatus('soc-post-status',msg,true);
          if(typeof socialLoadTodayPosts==='function')socialLoadTodayPosts();
        })
        .catch(function(e){socialStatus('soc-post-status','\u274C '+e.message,false);if(btn){btn.disabled=false;btn.style.opacity='';btn.innerHTML=_orig;}});
    };
    if(typeof dlConfirm==='function'){
      dlConfirm({icon:'bell-ring',title:'Tagesinfo-Push senden?',msg:'Alle Tagesinfo-Abonnenten erhalten eine Push-Benachrichtigung f\u00fcr diesen Post.',ok:'Push senden',cancel:'Abbrechen',color:'#7c3aed'},doPush);
    } else { doPush(); }
  };

  // --- Geplante Posts laden (heute + morgen) ---
  window.socialLoadTodayPosts=function(){
    var wrap=document.getElementById('soc-today-posts');
    var list=document.getElementById('soc-today-posts-list');
    if(!wrap||!list)return;
    var today=new Date();var td=today.getFullYear()+'-'+String(today.getMonth()+1).padStart(2,'0')+'-'+String(today.getDate()).padStart(2,'0');
    var tom=new Date(Date.now()+86400000);var tmr=tom.getFullYear()+'-'+String(tom.getMonth()+1).padStart(2,'0')+'-'+String(tom.getDate()).padStart(2,'0');
    fetch(API+'/social-post').then(function(r){return r.json();}).then(function(res){
      var all=res.posts||res.items||[];
      var todayPosts=all.filter(function(p){return p.datum&&p.datum.substring(0,10)===td;});
      var tomorrowPosts=all.filter(function(p){return p.datum&&p.datum.substring(0,10)===tmr;});
      if(!todayPosts.length&&!tomorrowPosts.length){
        // Sichtbarer Hinweis statt leerer Flaeche - das Desktop-Panel spiegelt
        // diesen Inhalt und waere sonst komplett leer.
        list.innerHTML='<div style="padding:22px 14px;text-align:center;color:#9ca3af;font-size:13px">Keine Posts f\u00fcr heute oder morgen.<br><span style="font-size:12px">Neue Posts erscheinen hier, sobald sie ver\u00f6ffentlicht oder geparkt wurden.</span></div>';
        wrap.style.display='none';
        if(typeof window._socCachePosts==='function')window._socCachePosts([]);
        if(typeof window.socSyncDeskPosts==='function')window.socSyncDeskPosts();
        return;
      }
      if(typeof window._socCachePosts==='function')window._socCachePosts(todayPosts.concat(tomorrowPosts));
      wrap.style.display='';
      var html='';
      function timeStr(d){if(!d)return '';var m=d.match(/T(\d{2}:\d{2})/);return m?m[1]:'';}
      function renderCard(p){
        var cnt=p.items?p.items.length:0;
        var isDraft=p.status==='entwurf';
        var pid=M.esc(p.id);
        var borderColor=isDraft?'#f59e0b':'#22c55e';
        var zeit=timeStr(p.datum);
        var pushCount=parseInt(p.push_count||0,10)||0;
        var lastPush=timeStr(p.last_push_at)||'';
        // Card container
        html+='<div style="border-left:3px solid '+borderColor+';border-radius:8px;padding:8px 10px;margin-bottom:6px;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.06);transition:box-shadow .15s" onmouseenter="this.style.boxShadow=\'0 2px 8px rgba(0,0,0,.1)\'" onmouseleave="this.style.boxShadow=\'0 1px 3px rgba(0,0,0,.06)\'">';
        // Header row: status icon + title + time + actions
        html+='<div style="display:flex;align-items:center;gap:6px">';
        if(isDraft) html+='<span title="Entwurf" style="flex-shrink:0">'+lucideIcon('file-edit',14,'#f59e0b')+'</span>';
        else html+='<span title="Ver\u00f6ffentlicht" style="flex-shrink:0">'+lucideIcon('check-circle',14,'#22c55e')+'</span>';
        html+='<span style="font-weight:600;font-size:12px;color:#1f2937;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+M.esc(p.titel||'Post')+'</span>';
        if(zeit) html+='<span style="font-size:10px;color:#9ca3af;white-space:nowrap">'+M.esc(zeit)+'</span>';
        html+='</div>';
        // Push-Status Badge
        if(!isDraft){
          html+='<div style="margin-top:5px">';
          if(pushCount>0){
            html+='<span title="Als Tagesinfo-Push gesendet'+(lastPush?' um '+M.esc(lastPush):'')+'" style="display:inline-flex;align-items:center;gap:3px;font-size:10px;font-weight:600;background:#f0fdf4;color:#16a34a;border:1px solid #bbf7d0;padding:1px 7px;border-radius:10px">'+lucideIcon('bell',11,'#16a34a')+' gepusht'+(pushCount>1?' \u00d7'+pushCount:'')+(lastPush?' \u00b7 '+M.esc(lastPush):'')+'</span>';
          } else {
            html+='<span title="Wurde noch nicht als Push gesendet" style="display:inline-flex;align-items:center;gap:3px;font-size:10px;font-weight:600;background:#f9fafb;color:#9ca3af;border:1px solid #e5e7eb;padding:1px 7px;border-radius:10px">'+lucideIcon('bell-off',11,'#9ca3af')+' nicht gepusht</span>';
          }
          html+='</div>';
        }
        // Product tags (always visible, compact)
        if(cnt>0){
          html+='<div style="display:flex;flex-wrap:wrap;gap:3px;margin-top:5px">';
          var maxShow=4;
          (p.items||[]).slice(0,maxShow).forEach(function(it){
            html+='<span style="font-size:10px;background:#f3f4f6;color:#374151;padding:1px 6px;border-radius:4px;white-space:nowrap;max-width:140px;overflow:hidden;text-overflow:ellipsis;display:inline-block">'+M.esc(it.name||'?');
            if(it.preis) html+=' <b style="color:#2e7d32">'+M.esc(String(it.preis))+'\u20AC</b>';
            html+='</span>';
          });
          if(cnt>maxShow) html+='<span style="font-size:10px;color:#9ca3af;padding:1px 4px">+'+(cnt-maxShow)+'</span>';
          html+='</div>';
        }
        // Freitext snippet
        if(p.freitext||p.text){
          var txt=M.esc((p.freitext||p.text).substring(0,60));
          if((p.freitext||p.text).length>60) txt+='...';
          html+='<div style="font-size:10px;color:#6b7280;font-style:italic;margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+txt+'</div>';
        }
        // Action row — icon buttons
        html+='<div style="display:flex;gap:3px;margin-top:6px;align-items:center">';
        html+='<button onclick="socialPostBild(\''+pid+'\')" title="Erstelltes Bild anzeigen" style="display:inline-flex;align-items:center;gap:3px;font-size:10px;padding:3px 8px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;cursor:pointer;color:#334155;font-weight:600">'+lucideIcon('image',12)+' Bild</button>';
        if(isDraft){
          html+='<button onclick="socialEditDraft(\''+pid+'\')" title="Bearbeiten" style="display:inline-flex;align-items:center;gap:3px;font-size:10px;padding:3px 8px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:6px;cursor:pointer;color:#2563eb;font-weight:600">'+lucideIcon('pencil',12)+' Bearbeiten</button>';
          html+='<button onclick="socialPublishDraft(\''+pid+'\')" title="Jetzt senden" style="display:inline-flex;align-items:center;gap:3px;font-size:10px;padding:3px 8px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:6px;cursor:pointer;color:#16a34a;font-weight:600">'+lucideIcon('send',12)+' Senden</button>';
        } else {
          var pushLabel=pushCount>0?'Erneut pushen':'Push senden';
          html+='<button onclick="socialRepush(\''+pid+'\',this)" title="Tagesinfo-Push an Abonnenten senden" style="display:inline-flex;align-items:center;gap:3px;font-size:10px;padding:3px 8px;background:#f5f3ff;border:1px solid #ddd6fe;border-radius:6px;cursor:pointer;color:#7c3aed;font-weight:600">'+lucideIcon('bell-ring',12)+' '+pushLabel+'</button>';
        }
        html+='<span style="flex:1"></span>';
        html+='<button onclick="socialDeletePost(\''+pid+'\')" title="L\u00f6schen" style="display:inline-flex;align-items:center;justify-content:center;gap:4px;min-height:40px;min-width:40px;padding:0 12px;font-size:12px;font-weight:600;background:#fef2f2;border:1px solid #fecaca;border-radius:8px;cursor:pointer;color:#dc2626">'+lucideIcon('trash-2',15)+' L\u00f6schen</button>';
        html+='</div></div>';
      }
      function renderGroup(posts,label,color){
        if(!posts.length)return;
        html+='<div style="font-size:10px;font-weight:600;color:'+color+';margin:6px 0 4px;text-transform:uppercase;letter-spacing:.5px">'+M.esc(label)+'</div>';
        posts.forEach(renderCard);
      }
      renderGroup(todayPosts,'Heute','#16a34a');
      renderGroup(tomorrowPosts,'Morgen','#2563eb');
      list.innerHTML=html;
      if(typeof lucide!=='undefined') lucide.createIcons({attrs:{class:'lucide-inline'},nameAttr:'data-lucide'});
      if(typeof window.socSyncDeskPosts==='function') window.socSyncDeskPosts();
    }).catch(function(){wrap.style.display='none';});
  };

  // --- Individual Meal Poster ---
  window.socialGenMealPoster=function(idx){
    var sel=socialGatherSelected();var mtItems=sel.filter(function(p){return p.kategorie==='Mittagessen';});var meal=mtItems[idx];if(!meal)return;
    var pName=meal.name||'';var imgUrl='';var _socMtBilder=M._socMtBilder();var _socialKatalog=M._socialKatalog();var _socFreeItems=M._socFreeItems();
    var _mtHit=socMtBild(pName);if(_mtHit&&_mtHit.bild_url)imgUrl=_mtHit.bild_url;if(!imgUrl&&meal.bild_url)imgUrl=meal.bild_url;if(!imgUrl){var katItem=_socialKatalog.find(function(k){return k.id===meal.id;});if(katItem&&katItem.bild_url)imgUrl=katItem.bild_url;}if(!imgUrl){var freeItem=_socFreeItems.find(function(f){return f.id===meal.id;});if(freeItem&&freeItem.bild_data)imgUrl=freeItem.bild_data;}
    var canvas=document.getElementById('soc-post-canvas');if(!canvas)return;var ctx=canvas.getContext('2d');var W=540,H=540,SCALE=2;canvas.width=W*SCALE;canvas.height=H*SCALE;ctx.setTransform(SCALE,0,0,SCALE,0,0);
    function drawMealPoster(foodImg){
      ctx.fillStyle='#faf5ef';ctx.fillRect(0,0,W,H);var imgAreaH=270;
      if(foodImg){var iw=foodImg.width,ih=foodImg.height;var scale=Math.max(W/iw,imgAreaH/ih);var dw=iw*scale,dh=ih*scale;var dx=(W-dw)/2,dy=(imgAreaH-dh)/2;ctx.save();ctx.beginPath();ctx.rect(0,0,W,imgAreaH);ctx.clip();ctx.drawImage(foodImg,dx,dy,dw,dh);var grad=ctx.createLinearGradient(0,imgAreaH-80,0,imgAreaH);grad.addColorStop(0,'rgba(250,245,239,0)');grad.addColorStop(1,'rgba(250,245,239,1)');ctx.fillStyle=grad;ctx.fillRect(0,imgAreaH-80,W,80);ctx.restore();}
      else{ctx.fillStyle='#e8dfd3';ctx.fillRect(0,0,W,imgAreaH);ctx.fillStyle='#c9b99a';ctx.font='48px "Segoe UI",system-ui,sans-serif';ctx.textAlign='center';ctx.fillText('\uD83C\uDF7D',W/2,imgAreaH/2+16);}
      ctx.fillStyle='rgba(255,255,255,0.92)';var logoW=180,logoH=46,logoX=W-logoW-10,logoY=10;ctx.beginPath();ctx.moveTo(logoX+8,logoY);ctx.lineTo(logoX+logoW-8,logoY);ctx.quadraticCurveTo(logoX+logoW,logoY,logoX+logoW,logoY+8);ctx.lineTo(logoX+logoW,logoY+logoH-8);ctx.quadraticCurveTo(logoX+logoW,logoY+logoH,logoX+logoW-8,logoY+logoH);ctx.lineTo(logoX+8,logoY+logoH);ctx.quadraticCurveTo(logoX,logoY+logoH,logoX,logoY+logoH-8);ctx.lineTo(logoX,logoY+8);ctx.quadraticCurveTo(logoX,logoY,logoX+8,logoY);ctx.closePath();ctx.fill();ctx.fillStyle='#2e7d32';ctx.font='bold 13px "Segoe UI",system-ui,sans-serif';ctx.textAlign='center';ctx.fillText('DORFLADEN',logoX+logoW/2,logoY+20);ctx.fillText('OBERORNAU',logoX+logoW/2,logoY+36);
      ctx.fillStyle='#6b8c42';ctx.font='11px "Segoe UI",system-ui,sans-serif';ctx.fillText('\uD83C\uDF3F FRISCH \u2022 REGIONAL \u2022 NACHHALTIG \uD83C\uDF3F',W/2,imgAreaH+16);
      var ty2=imgAreaH+50;ctx.fillStyle='#5b7a3a';ctx.font='italic bold 32px Georgia,"Times New Roman",serif';ctx.fillText('Mittagessen',W/2,ty2);
      var now=socialPosterDate();var days=['SONNTAG','MONTAG','DIENSTAG','MITTWOCH','DONNERSTAG','FREITAG','SAMSTAG'];ty2+=38;ctx.fillStyle='#374151';ctx.font='bold 22px "Segoe UI",system-ui,sans-serif';ctx.fillText(days[now.getDay()],W/2,ty2);
      ty2+=40;ctx.fillStyle='rgba(107,140,66,0.18)';ctx.beginPath();ctx.ellipse(W/2,ty2-10,90,18,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#2e7d32';ctx.font='bold 20px "Segoe UI",system-ui,sans-serif';ctx.fillText('Men\u00fc '+(idx+1),W/2,ty2);
      ty2+=36;ctx.fillStyle='#1f2937';ctx.font='15px "Segoe UI",system-ui,sans-serif';var nameLines=socialWrapText(ctx,meal.name,W-60);nameLines.forEach(function(line){ctx.fillText(line,W/2,ty2);ty2+=20;});
      if(meal.preis){ty2+=6;ctx.fillStyle='#6b7280';ctx.font='13px "Segoe UI",system-ui,sans-serif';ctx.fillText('\u20AC'+meal.preis,W/2,ty2);}
      canvas.scrollIntoView({behavior:'smooth',block:'nearest'});
      canvas.toBlob(function(blob){if(!blob)return;var url=URL.createObjectURL(blob);var a=document.createElement('a');a.href=url;a.download='mittagessen-menue-'+(idx+1)+'.png';document.body.appendChild(a);a.click();document.body.removeChild(a);setTimeout(function(){URL.revokeObjectURL(url);},2000);},'image/png');
    }
    if(imgUrl){socialStatus('soc-post-status','Lade Bild...',true);var img=new Image();img.crossOrigin='anonymous';img.onload=function(){drawMealPoster(img);socialStatus('soc-post-status','',true);};img.onerror=function(){drawMealPoster(null);};img.src=imgUrl;}else{drawMealPoster(null);}
  };

  // --- WA Katalog ---
  window.waKatalogLoad=function(){var list=document.getElementById('wa-katalog-list');var empty=document.getElementById('wa-katalog-empty');var loading=document.getElementById('wa-katalog-loading');if(list)list.innerHTML='';if(empty)empty.style.display='none';if(loading)loading.style.display='block';socialStatus('wa-katalog-status','Lade WhatsApp Katalog...',true);
    fetch(API+'/meta-catalog').then(function(r){return r.json();}).then(function(res){if(loading)loading.style.display='none';if(res.error){socialStatus('wa-katalog-status','\u274C '+res.error,false);return;}var products=res.products||[];if(!products.length){if(empty)empty.style.display='block';socialStatus('wa-katalog-status','Katalog ist leer.',true);return;}socialStatus('wa-katalog-status','\u2705 '+products.length+' Produkte geladen',true);
      var html='<table style="width:100%;border-collapse:collapse;font-size:13px"><thead><tr style="background:#f9fafb;text-align:left"><th style="padding:8px;border-bottom:2px solid #e5e7eb">Bild</th><th style="padding:8px;border-bottom:2px solid #e5e7eb">Name</th><th style="padding:8px;border-bottom:2px solid #e5e7eb">Preis</th><th style="padding:8px;border-bottom:2px solid #e5e7eb">Status</th><th style="padding:8px;border-bottom:2px solid #e5e7eb">Aktion</th></tr></thead><tbody>';
      products.forEach(function(p){var imgHtml=p.image_url?'<img src="'+p.image_url+'" style="width:50px;height:50px;object-fit:cover;border-radius:6px" onerror="this.src=\'\'">':'<span style="color:#9ca3af">&#128247;</span>';var priceStr=p.price?((parseInt(p.price)/100).toFixed(2)+' \u20AC'):'\u2013';var statusBadge=p.availability==='in stock'?'<span style="background:#dcfce7;color:#166534;padding:2px 8px;border-radius:10px;font-size:11px">Verf\u00FCgbar</span>':'<span style="background:#fef2f2;color:#991b1b;padding:2px 8px;border-radius:10px;font-size:11px">'+p.availability+'</span>';var rid=p.retailer_id||'';html+='<tr style="border-bottom:1px solid #f3f4f6"><td style="padding:8px">'+imgHtml+'</td><td style="padding:8px;font-weight:600">'+((p.name||'').replace(/</g,'&lt;'))+'</td><td style="padding:8px">'+priceStr+'</td><td style="padding:8px">'+statusBadge+'</td><td style="padding:8px"><button onclick="waKatalogDelete(\''+rid.replace(/'/g,"\\'")+'\')" style="padding:4px 10px;font-size:11px;background:#f3f4f6;border:1px solid #d1d5db;border-radius:6px;cursor:pointer">\u274C</button></td></tr>';});
      html+='</tbody></table>';if(list)list.innerHTML=html;}).catch(function(e){if(loading)loading.style.display='none';socialStatus('wa-katalog-status','\u274C '+e.message,false);});};
  window.waKatalogDelete=function(retailerId){dlConfirm({icon:'\uD83D\uDDD1\uFE0F',title:'Produkt l\u00F6schen?',msg:'"'+retailerId+'" wird aus dem Katalog entfernt.',ok:'L\u00F6schen',color:'#dc2626'},function(){socialStatus('wa-katalog-status','\u23F3 L\u00F6sche...',true);fetch(API+'/meta-catalog?retailer_id='+encodeURIComponent(retailerId),{method:'DELETE'}).then(function(r){return r.json();}).then(function(res){if(res.success){socialStatus('wa-katalog-status','\u2705 Gel\u00F6scht',true);waKatalogLoad();}else{socialStatus('wa-katalog-status','\u274C '+JSON.stringify(res.response||res),false);}}).catch(function(e){socialStatus('wa-katalog-status','\u274C '+e.message,false);});});};
  window.waKatalogDeleteAll=function(){dlConfirm({icon:'\u26A0\uFE0F',title:'Alle Produkte l\u00F6schen?',msg:'ALLE Produkte werden unwiderruflich entfernt.',ok:'Alle l\u00F6schen',color:'#dc2626'},function(){socialStatus('wa-katalog-status','\u23F3 Lade...',true);fetch(API+'/meta-catalog').then(function(r){return r.json();}).then(function(res){var products=res.products||[];if(!products.length){socialStatus('wa-katalog-status','Bereits leer.',true);return;}socialStatus('wa-katalog-status','\u23F3 L\u00F6sche '+products.length+'...',true);Promise.all(products.map(function(p){return fetch(API+'/meta-catalog?retailer_id='+encodeURIComponent(p.retailer_id||''),{method:'DELETE'}).then(function(r){return r.json();});})).then(function(results){var ok=results.filter(function(r){return r.success;}).length;socialStatus('wa-katalog-status','\u2705 '+ok+'/'+products.length+' gel\u00F6scht',ok===products.length);waKatalogLoad();});}).catch(function(e){socialStatus('wa-katalog-status','\u274C '+e.message,false);});});};
  window.waKatalogUpload=function(){socialStatus('wa-katalog-status','\u23F3 Lade heutige Mittagessen...',true);var todayMeals=M.socialGetTodayMeals();if(!todayMeals.length){socialStatus('wa-katalog-status','\u274C Keine Mittagessen f\u00FCr heute gefunden.',false);return;}var _socMtBilder=M._socMtBilder();
    M.socialLoadMtBilder(function(){var meals=todayMeals.map(function(m){var hasImg=!!(socMtBild(m.gericht)&&socMtBild(m.gericht).bild_url);return{gericht:m.gericht,preis:m.preis,has_image:hasImg};});socialStatus('wa-katalog-status','\u23F3 Sende '+meals.length+' Gerichte...',true);fetch(API+'/meta-catalog',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({meals:meals})}).then(function(r){return r.json();}).then(function(res){if(res.error){socialStatus('wa-katalog-status','\u274C '+res.error,false);return;}socialStatus('wa-katalog-status','\u2705 '+res.succeeded+'/'+res.total+' aktualisiert',res.failed===0);waKatalogLoad();}).catch(function(e){socialStatus('wa-katalog-status','\u274C '+e.message,false);});});};
  window.socialSyncMetaCatalog=function(){var selected=socialGatherSelected();var mtItems=selected.filter(function(p){return p.kategorie==='Mittagessen';});if(!mtItems.length){socialStatus('soc-post-status','Keine Mittagessen ausgew\u00e4hlt',false);return;}socialStatus('soc-post-status','\u23F3 Sende...',true);var meals=mtItems.map(function(m){return{gericht:m.name,preis:m.preis,has_image:!!(socMtBild(m.name)&&socMtBild(m.name).bild_url)};});fetch(API+'/meta-catalog',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({meals:meals})}).then(function(r){return r.json();}).then(function(res){if(res.error){socialStatus('soc-post-status','\u274C '+res.error,false);return;}socialStatus('soc-post-status','\u2705 '+res.succeeded+'/'+res.total+' aktualisiert',res.failed===0);}).catch(function(e){socialStatus('soc-post-status','\u274C '+e.message,false);});};

  // Expose socialLoadMtBilder on window for CMS wochenplan usage.
  // WICHTIG: nicht ueberschreiben, wenn social.js die Funktion schon gesetzt
  // hat. Der frueher hier stehende Fallback `|| function(){}` hat die
  // funktionierende Ladefunktion durch eine leere Attrappe ersetzt (sie war
  // nie in _socialModule veroeffentlicht) - die Mittagstisch-Bilder wurden
  // dadurch nie nachgeladen und der Rueckruf nie ausgeloest.
  if(typeof M.socialLoadMtBilder==='function') window.socialLoadMtBilder=M.socialLoadMtBilder;
  else if(typeof window.socialLoadMtBilder!=='function') window.socialLoadMtBilder=function(cb){if(cb)cb();};

  // ═══════════════════════════════════════════════════════════════════════
  //  VORSCHAU: einpassen, zoomen, Vollbild
  // ═══════════════════════════════════════════════════════════════════════
  // Die Vorschau soll IMMER komplett sichtbar sein - ohne Scrollen. Dazu wird
  // das Poster auf den Platz skaliert, der in der rechten Spalte uebrig ist.
  // Wer Details sehen will, zoomt oder oeffnet die Vollbild-Ansicht.
  var SOC_ZOOM_STEPS=[1,1.25,1.5,2,2.5,3];
  var _socZoomIdx=0;

  function socPreviewCanvas(){
    var meal=document.getElementById('soc-post-canvas-meal');
    if(meal&&meal.style.display!=='none')return meal;
    return document.getElementById('soc-post-canvas');
  }
  function socPreviewDesktop(){
    return window.matchMedia&&window.matchMedia('(min-width:900px)').matches;
  }

  window.socPreviewFit=function(){
    var daily=document.getElementById('soc-post-canvas');
    if(!daily||!daily.parentNode)return;
    if(_socFitBusy)return;
    _socFitBusy=true;
    try{ _socPreviewFitInner(daily); } finally { _socFitBusy=false; }
  };
  var _socFitBusy=false;
  function _socPreviewFitInner(daily){
    var wrap=daily.parentNode;
    var meal=document.getElementById('soc-post-canvas-meal');
    var all=[daily,meal].filter(Boolean);
    var bar=document.getElementById('soc-zoom-bar');
    // Mobil: natuerliches Scrollen, keine Skalierung.
    if(!socPreviewDesktop()){
      all.forEach(function(c){c.style.width='';c.style.height='';c.style.maxWidth='100%';c.style.maxHeight='';c.style.marginLeft='';c.style.marginRight='';});
      wrap.style.maxHeight='';wrap.style.overflow='';
      if(bar)bar.style.display='none';
      return;
    }
    if(bar)bar.style.display='inline-flex';
    if(wrap.offsetParent===null)return; // Panel gerade nicht sichtbar
    var col=document.getElementById('soc-col-right');
    var refBottom=window.innerHeight;
    if(col){
      var cr=col.getBoundingClientRect();
      // Das Innenabstands-Polster der Spalte zaehlt zur Hoehe - ohne Abzug
      // bleibt genau dieser Rest scrollbar.
      var ccs=window.getComputedStyle(col);
      var colPad=parseFloat(ccs.paddingBottom)||0;
      if(cr.bottom>0)refBottom=Math.min(refBottom,cr.bottom-colPad);
    }
    var wr=wrap.getBoundingClientRect();
    var cs=window.getComputedStyle(wrap);
    var padY=(parseFloat(cs.paddingTop)||0)+(parseFloat(cs.paddingBottom)||0);
    var padX=(parseFloat(cs.paddingLeft)||0)+(parseFloat(cs.paddingRight)||0);
    // Alles ausser den Canvas selbst (Beschriftungen, Knopfzeile) braucht Platz.
    var extra=0;
    Array.prototype.forEach.call(wrap.children,function(el){
      if(el===daily||el===meal)return;
      if(el.offsetParent===null)return;
      var st=window.getComputedStyle(el);
      extra+=el.offsetHeight+(parseFloat(st.marginTop)||0)+(parseFloat(st.marginBottom)||0);
    });
    var boxH=Math.floor(refBottom-wr.top-padY-extra-12);
    var boxW=Math.floor(wrap.clientWidth-padX);
    wrap.style.maxHeight=Math.max(120,Math.floor(refBottom-wr.top-8))+'px';
    wrap.style.overflow='auto';
    if(boxH<120||boxW<80)return;
    var zoom=SOC_ZOOM_STEPS[_socZoomIdx]||1;
    var visible=all.filter(function(c){return c.style.display!=='none';});
    // Zwei sichtbare Poster teilen sich die Hoehe.
    var share=visible.length>1?Math.floor((boxH-12)/visible.length):boxH;
    all.forEach(function(c){
      if(!c.width||!c.height)return;
      var r=c.width/c.height;
      var h=(c.style.display!=='none')?share:boxH;
      var fitW=Math.min(boxW,h*r);
      var fitH=fitW/r;
      c.style.maxWidth='none';c.style.maxHeight='none';
      c.style.width=Math.round(fitW*zoom)+'px';
      c.style.height=Math.round(fitH*zoom)+'px';
      // socialGenPreview setzt display:block - ohne auto-Raender stuende das
      // Poster dann linksbuendig statt mittig in der Spalte.
      c.style.marginLeft='auto';c.style.marginRight='auto';
    });
    var lvl=document.getElementById('soc-zoom-lvl');
    if(lvl)lvl.textContent=(_socZoomIdx===0)?'Einpassen':Math.round(zoom*100)+'%';
  }

  window.socPreviewZoom=function(dir){
    if(dir===0)_socZoomIdx=0;
    else _socZoomIdx=Math.max(0,Math.min(SOC_ZOOM_STEPS.length-1,_socZoomIdx+dir));
    window.socPreviewFit();
  };

  // ── Vollbild-Ansicht (auch fuer gespeicherte Posts) ────────────────────
  // Zeigt eine KOPIE des Canvas. Kopieren statt Verschieben, damit die
  // Vorschau in der Spalte stehen bleibt; funktioniert auch bei "tainted"
  // Canvas (Fremdbilder) - nur das Herunterladen ist dann gesperrt.
  window.socCloseLightbox=function(){
    var ov=document.getElementById('soc-lightbox');
    if(ov&&ov.parentNode)ov.parentNode.removeChild(ov);
    document.removeEventListener('keydown',_socLightboxKey);
  };
  function _socLightboxKey(e){if(e.key==='Escape')window.socCloseLightbox();}
  function socLightbox(srcCanvas,titel,dateiname){
    window.socCloseLightbox();
    var ov=document.createElement('div');
    ov.id='soc-lightbox';
    ov.style.cssText='position:fixed;top:0;left:0;right:0;bottom:0;z-index:99999;background:rgba(17,24,39,.9);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:16px;box-sizing:border-box';

    var head=document.createElement('div');
    head.style.cssText='color:#fff;font-size:14px;font-weight:600;text-align:center;max-width:96vw';
    head.textContent=titel||'Vorschau';
    var canvas=document.createElement('canvas');
    canvas.width=srcCanvas.width;canvas.height=srcCanvas.height;
    try{canvas.getContext('2d').drawImage(srcCanvas,0,0);}catch(e){}
    canvas.style.cssText='max-width:96vw;max-height:78vh;width:auto;height:auto;border-radius:12px;background:#faf9f6;box-shadow:0 12px 40px rgba(0,0,0,.55)';
    var foot=document.createElement('div');
    foot.style.cssText='display:flex;gap:10px;align-items:center';
    var dl=document.createElement('button');
    dl.type='button';
    dl.style.cssText='padding:10px 18px;font-size:14px;font-weight:600;border:none;border-radius:10px;background:#2e7d4f;color:#fff;cursor:pointer;min-height:44px';
    dl.textContent='Bild speichern';
    dl.onclick=function(){
      try{
        canvas.toBlob(function(blob){
          if(!blob){head.textContent='Bild konnte nicht gespeichert werden.';return;}
          var url=URL.createObjectURL(blob);
          var a=document.createElement('a');a.href=url;a.download=(dateiname||'dorfladen-post')+'.png';
          document.body.appendChild(a);a.click();document.body.removeChild(a);
          setTimeout(function(){URL.revokeObjectURL(url);},2000);
        },'image/png');
      }catch(err){head.textContent='Bild kann wegen der Bildquellen nicht gespeichert werden.';}
    };
    var close=document.createElement('button');
    close.type='button';
    close.style.cssText='padding:10px 18px;font-size:14px;font-weight:600;border:1px solid rgba(255,255,255,.5);border-radius:10px;background:transparent;color:#fff;cursor:pointer;min-height:44px';
    close.textContent='Schlie\u00dfen';
    close.onclick=window.socCloseLightbox;
    foot.appendChild(dl);foot.appendChild(close);
    ov.appendChild(head);ov.appendChild(canvas);ov.appendChild(foot);
    document.body.appendChild(ov);
    document.addEventListener('keydown',_socLightboxKey);
  }

  window.socPreviewVollbild=function(){
    var c=socPreviewCanvas();
    if(!c||c.style.display==='none'||!c.width){
      socialStatus('soc-post-status','Bitte zuerst Produkte ausw\u00e4hlen \u2013 dann gibt es eine Vorschau.',false);
      return;
    }
    var t=(document.getElementById('soc-post-titel')||{}).value||'Vorschau';
    socLightbox(c,t,'dorfladen-vorschau');
  };

  // ── Zoom-Leiste in den Vorschau-Kopf einhaengen ────────────────────────
  function socBuildZoomBar(){
    if(document.getElementById('soc-zoom-bar'))return;
    var step=document.getElementById('soc-step-3');
    if(!step)return;
    var host=step.querySelector('.k-oc-actions');
    if(!host)return;
    var bar=document.createElement('span');
    bar.id='soc-zoom-bar';
    bar.style.cssText='display:none;align-items:center;gap:4px;margin-right:8px';
    var bs='min-height:34px;min-width:34px;padding:0 9px;font-size:14px;font-weight:600;border:1px solid #d1d5db;border-radius:8px;background:#fff;color:#374151;cursor:pointer';
    bar.innerHTML=''
      +'<button type="button" title="Kleiner" style="'+bs+'">\u2212</button>'
      +'<span id="soc-zoom-lvl" style="font-size:11px;font-weight:600;color:#6b7280;min-width:62px;text-align:center">Einpassen</span>'
      +'<button type="button" title="Gr\u00f6\u00dfer" style="'+bs+'">+</button>'
      +'<button type="button" title="Vollbild" style="'+bs+';margin-left:2px">\u26f6</button>';
    var btns=bar.querySelectorAll('button');
    btns[0].onclick=function(e){e.stopPropagation();window.socPreviewZoom(-1);};
    btns[1].onclick=function(e){e.stopPropagation();window.socPreviewZoom(1);};
    btns[2].onclick=function(e){e.stopPropagation();window.socPreviewVollbild();};
    host.insertBefore(bar,host.firstChild);
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  POSTS & ENTWUERFE: erstelltes Bild erneut anzeigen
  // ═══════════════════════════════════════════════════════════════════════
  var _socPostCache={};
  function socParseDatum(s){
    var m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(s||''));
    if(!m)return null;
    return new Date(parseInt(m[1],10),parseInt(m[2],10)-1,parseInt(m[3],10),12,0,0);
  }
  function socRenderPostCanvas(p){
    var items=(p.items||[]).map(function(it){
      return {id:it.id,name:it.name,kategorie:it.kategorie,preis:it.preis,ab_uhr:it.ab_uhr,bild_url:it.bild_url};
    });
    var job=socLoadImgs(socialResolveImgMap(items));
    return job.ready.then(function(){
      var canvas=document.createElement('canvas');
      // Das Poster traegt das Datum SEINES Posts, nicht das heutige.
      _socDateOverride=socParseDatum(p.ziel_datum||p.datum);
      try{
        socialDrawCompact(canvas,canvas.getContext('2d'),540,items,p.titel||'Heute im Dorfladen',job.imgs,2);
      } finally { _socDateOverride=null; }
      return canvas;
    });
  }
  window.socialPostBild=function(postId){
    var p=_socPostCache[postId];
    var load=p?Promise.resolve(p):fetch(API+'/social-post').then(function(r){return r.json();}).then(function(res){
      var all=res.posts||res.items||[];
      return all.filter(function(x){return String(x.id)===String(postId);})[0];
    });
    socialStatus('soc-post-status','\u23f3 Bild wird erzeugt\u2026',true);
    load.then(function(post){
      if(!post)throw new Error('Post nicht gefunden');
      return socRenderPostCanvas(post).then(function(canvas){
        socialStatus('soc-post-status','',true);
        socLightbox(canvas,post.titel||'Post',(post.ziel_datum||post.datum||'post').substring(0,10));
      });
    }).catch(function(e){
      socialStatus('soc-post-status','\u274c Bild konnte nicht erzeugt werden ('+(e&&e.message?e.message:'Fehler')+')',false);
    });
  };
  window._socCachePosts=function(posts){
    _socPostCache={};
    (posts||[]).forEach(function(p){if(p&&p.id!==undefined)_socPostCache[p.id]=p;});
  };

  // ── Start: Zoom-Leiste bauen, Groesse ueberwachen ──────────────────────
  function socPreviewInit(){
    socBuildZoomBar();
    window.socPreviewFit();
    var t=null;
    window.addEventListener('resize',function(){clearTimeout(t);t=setTimeout(window.socPreviewFit,120);});
    var col=document.getElementById('soc-col-right');
    if(col&&window.ResizeObserver){
      // Die Spalte wird erst beim Oeffnen des Tabs sichtbar - dann neu messen.
      new ResizeObserver(function(){window.socPreviewFit();}).observe(col);
    }
    // Beim Wechsel auf 'Posts & Entwuerfe' die Liste frisch laden, damit dort
    // nie ein leerer Bereich steht (der Klon uebernimmt sonst alten Inhalt).
    var tabPosts=document.getElementById('soc-desk-tab-posts');
    if(tabPosts)tabPosts.addEventListener('click',function(){
      if(typeof window.socialLoadTodayPosts==='function')window.socialLoadTodayPosts();
    });
    var tabEdit=document.getElementById('soc-desk-tab-edit');
    if(tabEdit)tabEdit.addEventListener('click',function(){setTimeout(window.socPreviewFit,50);});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',socPreviewInit);
  else socPreviewInit();
})();
