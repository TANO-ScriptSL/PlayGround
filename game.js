(() => {
  'use strict';
  const canvas = document.querySelector('#game');
  const ctx = canvas.getContext('2d');
  const ui = Object.fromEntries(['questCount','questBar','xpBar','xpText','healthFill','manaFill','potionCount','goldCount','toast','lootDot','areaName','combatTip','panelOverlay','panelContent','intro','helpOverlay'].map(id => [id, document.getElementById(id)]));
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  const rand = (a,b) => a + Math.random()*(b-a);
  const world = { min:-25, max:25 };
  const player = {x:0,y:0,hp:100,maxHp:100,mana:100,maxMana:100,xp:0,level:1,gold:0,potions:3,walk:0,attack:0,hit:0,dir:0,invuln:0};
  let camera={x:0,y:0}, target=null, attackTarget=null, pointer={x:0,y:0}, last=performance.now(), elapsed=0, toastTimer=0, opened=false, paused=false, kills=0, soundOn=false, lootFlash=0;
  let enemies=[], drops=[], particles=[], obstacles=[], held={}, audioCtx=null;
  const itemDefs = [
    {name:'Capa del exiliado',icon:'◈',rarity:'magic',desc:'Una capa gris que huele a lluvia vieja. +2 armadura.'},
    {name:'Diente de espectro',icon:'✦',rarity:'common',desc:'Un fragmento frío. Se vende por unas monedas.'},
    {name:'Anillo de brasa',icon:'○',rarity:'rare',desc:'El metal aún conserva el calor de un hogar perdido. +4 vida.'},
    {name:'Espada del ocaso',icon:'⚔',rarity:'legendary',desc:'Su hoja arde con una luz que no debería existir. +8 daño.'},
    {name:'Amuleto de ceniza',icon:'✧',rarity:'magic',desc:'Un amuleto de hueso cubierto de runas. +3 esencia.'}
  ];
  const inventory = [{name:'Espada mellada',icon:'⚔',rarity:'common',desc:'Una vieja espada de viaje. Daño básico: 12.'}];
  const treeData=[];
  // Deterministic landscape dressing so every visit feels authored.
  let seed=8147; const seeded=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
  for(let i=0;i<118;i++){
    const x=(seeded()-.5)*48,y=(seeded()-.5)*48;
    if(Math.hypot(x,y)<4)continue;
    const type=seeded()<.72?'tree':seeded()<.55?'rock':'stump';
    obstacles.push({x,y,type,size:rand(.8,1.35),tone:Math.floor(seeded()*4),sway:seeded()*TAU});
  }
  for(let i=0;i<8;i++){const a=i/8*TAU;enemies.push(makeEnemy(Math.cos(a)*rand(7,12),Math.sin(a)*rand(7,12),i<3?'wraith':'husk'));}
  function makeEnemy(x,y,type='wraith') { return {x,y,type,hp:type==='husk'?38:30,maxHp:type==='husk'?38:30,attack:rand(.4,1.5),hit:0,walk:rand(0,8),dir:0,dead:false,fade:0,notice:false}; }
  function resize(){const dpr=Math.min(devicePixelRatio||1,2);canvas.width=Math.floor(innerWidth*dpr);canvas.height=Math.floor(innerHeight*dpr);canvas.style.width=innerWidth+'px';canvas.style.height=innerHeight+'px';ctx.setTransform(dpr,0,0,dpr,0,0);}
  addEventListener('resize',resize);resize();
  function project(x,y){const dx=x-camera.x,dy=y-camera.y;return {x:innerWidth*.5+(dx-dy)*29,y:innerHeight*.49+(dx+dy)*14};}
  function unproject(sx,sy){const a=(sx-innerWidth*.5)/29,b=(sy-innerHeight*.49)/14;return {x:camera.x+(a+b)*.5,y:camera.y+(b-a)*.5};}
  function notify(text){ui.toast.textContent=text;ui.toast.classList.add('show');toastTimer=2.2;}
  function tone(freq,duration=0.08,wave='sine',volume=.035){if(!soundOn)return;try{audioCtx ||= new (window.AudioContext||window.webkitAudioContext)();const o=audioCtx.createOscillator(),g=audioCtx.createGain();o.type=wave;o.frequency.value=freq;g.gain.setValueAtTime(volume,audioCtx.currentTime);g.gain.exponentialRampToValueAtTime(.001,audioCtx.currentTime+duration);o.connect(g);g.connect(audioCtx.destination);o.start();o.stop(audioCtx.currentTime+duration);}catch(_){}}
  function addParticles(x,y,count,color,spread=2){for(let i=0;i<count;i++)particles.push({x,y,vx:rand(-spread,spread),vy:rand(-spread,spread),life:rand(.25,.65),max:.65,color,size:rand(1,3)});}
  function setTarget(x,y){target={x:clamp(x,world.min,world.max),y:clamp(y,world.min,world.max)};attackTarget=null;document.querySelector('#combatTip').style.opacity='0';}
  function findEnemyAt(sx,sy){let found=null,best=34;for(const e of enemies){if(e.dead)continue;const p=project(e.x,e.y-0.1);const d=Math.hypot(p.x-sx,p.y-sy);if(d<best){best=d;found=e;}}return found;}
  function closestEnemy(max=Infinity){let best=null,bd=max;for(const e of enemies){if(e.dead)continue;const d=dist(player,e);if(d<bd){bd=d;best=e;}}return best;}
  function strike(e,mult=1,spell=false){if(!e||e.dead)return;const damage=(spell?24:12)+Math.floor(Math.random()*5);e.hp-=damage*mult;e.hit=.18;e.notice=true;player.attack=.36;player.dir=Math.atan2(e.y-player.y,e.x-player.x);addParticles(e.x,e.y,spell?16:6,spell?'#a7c7d9':'#e5c581',spell?2.8:1.6);tone(spell?480:170,.1,spell?'triangle':'sawtooth');if(e.hp<=0)killEnemy(e);}
  function killEnemy(e){e.dead=true;e.fade=1;kills++;player.xp+=24;player.gold+=Math.floor(rand(4,13));tone(610,.18,'triangle',.04);addParticles(e.x,e.y,26,e.type==='wraith'?'#9cc7d4':'#c6a575',3.4);if(Math.random()<.54){const item={...itemDefs[Math.floor(Math.random()*itemDefs.length)],x:e.x+rand(-.4,.4),y:e.y+rand(-.4,.4),time:0};drops.push(item);}if(kills===1)notify('El espectro se disipa. +24 XP');if(kills>=6){notify('Misión completada · el sendero vuelve a callar');}checkLevel();updateUI();}
  function checkLevel(){const needed=player.level*100;while(player.xp>=needed){player.xp-=needed;player.level++;player.maxHp+=12;player.hp=player.maxHp;player.maxMana+=8;player.mana=player.maxMana;notify('¡Nivel '+player.level+'! Tu fuerza crece.');tone(720,.28,'sine',.055);}}
  function updateUI(){ui.questCount.textContent=Math.min(kills,6)+' / 6';ui.questBar.style.width=Math.min(kills/6*100,100)+'%';ui.xpBar.style.width=(player.xp/(player.level*100)*100)+'%';ui.xpText.textContent=player.xp+' / '+(player.level*100)+' XP';ui.healthFill.style.height=(player.hp/player.maxHp*100)+'%';ui.manaFill.style.height=(player.mana/player.maxMana*100)+'%';ui.potionCount.textContent=player.potions;ui.goldCount.textContent=player.gold;document.querySelector('.portrait-level').textContent=String(player.level).padStart(2,'0');document.querySelector('#lootDot').style.display=inventory.length>1?'block':'none';}
  function useSkill(name){if(paused||!opened)return;let button=document.querySelector(`[data-skill="${name}"]`);if(button?.dataset.cooling==='1')return;const cooldown=(b,secs)=>{if(!b)return;b.dataset.cooling='1';const bar=b.querySelector('.cooldown');bar.style.height='100%';bar.style.transition=`height ${secs}s linear`;requestAnimationFrame(()=>bar.style.height='0%');setTimeout(()=>{b.dataset.cooling='0';bar.style.transition='none';},secs*1000);};
    if(name==='dash'){cooldown(button,4.2);const e=closestEnemy(7);let dx=e?e.x-player.x:(target?target.x-player.x:Math.cos(player.dir)),dy=e?e.y-player.y:(target?target.y-player.y:Math.sin(player.dir)),l=Math.hypot(dx,dy)||1;player.x=clamp(player.x+dx/l*2.7,world.min,world.max);player.y=clamp(player.y+dy/l*2.7,world.min,world.max);addParticles(player.x,player.y,20,'#d3b677',3);player.invuln=.45;if(e&&dist(player,e)<2.1)strike(e,1.5,true);tone(300,.15,'triangle');}
    if(name==='nova'){if(player.mana<22){notify('Esencia insuficiente');return;}player.mana-=22;cooldown(button,6.5);let hits=0;for(const e of enemies)if(!e.dead&&dist(player,e)<5.4){strike(e,1.3,true);hits++;}for(let i=0;i<32;i++){const a=i/32*TAU;particles.push({x:player.x+Math.cos(a)*1.3,y:player.y+Math.sin(a)*1.3,vx:Math.cos(a)*3.2,vy:Math.sin(a)*3.2,life:.45,max:.45,color:'#9ecde8',size:2.5});}if(!hits)notify('El estallido de escarcha llena el aire');}
    if(name==='heal'){if(player.mana<18){notify('Esencia insuficiente');return;}if(player.hp>=player.maxHp){notify('Ya tienes toda la vida');return;}player.mana-=18;player.hp=Math.min(player.maxHp,player.hp+38);cooldown(button,7);addParticles(player.x,player.y,22,'#a4d39c',2.4);tone(520,.25,'sine');notify('Aliento vital · +38 vida');updateUI();}
  }
  function usePotion(){if(player.potions<=0){notify('No te quedan pociones');return;}if(player.hp>=player.maxHp){notify('Tu vida ya está al máximo');return;}player.potions--;player.hp=Math.min(player.maxHp,player.hp+48);addParticles(player.x,player.y,18,'#d77d5d',2);tone(420,.18,'sine');notify('Poción utilizada · +48 vida');updateUI();}
  function openPanel(kind){paused=true;ui.panelOverlay.classList.add('open');if(kind==='inventory')renderInventory();if(kind==='character')renderCharacter();if(kind==='map')renderMap();}
  function renderInventory(){ui.panelContent.innerHTML=`<div class="eyebrow">EQUIPO DEL ERRANTE</div><h2 class="modal-title">Inventario</h2><p class="modal-subtitle">${inventory.length} objetos · La rareza revela su poder</p><div class="inventory-grid">${Array.from({length:20},(_,i)=>{const item=inventory[i];return `<div class="item-slot ${item?'filled':''}" ${item?`data-item="${i}"`:''}>${item?`<span class="rarity-${item.rarity}">${item.icon}</span><i class="item-rarity" style="background:${rarityColor(item.rarity)}"></i>`:''}</div>`;}).join('')}</div><div class="item-details" id="itemDetails">Selecciona un objeto para ver sus propiedades.</div>`;ui.panelContent.querySelectorAll('[data-item]').forEach(el=>el.onclick=()=>{const it=inventory[+el.dataset.item];document.querySelector('#itemDetails').innerHTML=`<b class="rarity-${it.rarity}">${it.name}</b> · ${it.desc}`;});}
  function rarityColor(r){return {common:'#b9b3a5',magic:'#59a9ed',rare:'#e7c953',legendary:'#df873e'}[r]||'#b9b3a5';}
  function renderCharacter(){ui.panelContent.innerHTML=`<div class="eyebrow">TU VIAJE CONTINÚA</div><h2 class="modal-title">Errante · Nivel ${player.level}</h2><p class="modal-subtitle">Vagabundo humano · Forjado por el camino</p><div class="char-stats"><div class="stat-box"><span>VIDA</span><strong>${Math.ceil(player.hp)} / ${player.maxHp}</strong></div><div class="stat-box"><span>ESENCIA</span><strong>${Math.ceil(player.mana)} / ${player.maxMana}</strong></div><div class="stat-box"><span>DAÑO</span><strong>${12+Math.floor(player.level/2)}</strong></div><div class="stat-box"><span>CRIATURAS DERROTADAS</span><strong>${kills}</strong></div><div class="stat-box"><span>ORO</span><strong>${player.gold}</strong></div><div class="stat-box"><span>EXPERIENCIA</span><strong>${player.xp} XP</strong></div></div><p class="modal-subtitle">Cada nivel aumenta tu vida máxima. Las habilidades Q, W y E evolucionarán con tu aventura.</p>`;}
  function renderMap(){ui.panelContent.innerHTML=`<div class="eyebrow">MAPA DE VALDORA</div><h2 class="modal-title">El bosque marchito</h2><p class="modal-subtitle">Una ruta antigua atraviesa el territorio. El silencio no es natural.</p><div class="map-large"><span class="you-are-here">✦ TÚ</span></div><p class="modal-subtitle">Sendero de las Cenizas · Acto I · Nivel recomendado 1–5</p>`;}
  function closePanel(){ui.panelOverlay.classList.remove('open');paused=false;}
  function addDropToInventory(d){inventory.push({name:d.name,icon:d.icon,rarity:d.rarity,desc:d.desc});player.gold+=d.rarity==='legendary'?18:d.rarity==='rare'?9:3;lootFlash=1.2;notify(`${d.name} · ${d.rarity==='legendary'?'LEGENDARIO':d.rarity==='rare'?'RARO':d.rarity==='magic'?'MÁGICO':'COMÚN'}`);tone(760,.19,'triangle');updateUI();}

  function drawGround(){
    const w=innerWidth,h=innerHeight;ctx.fillStyle='#252a23';ctx.fillRect(0,0,w,h);
    // Layered ambient haze gives the flat ground a deep, torchlit atmosphere.
    const haze=ctx.createRadialGradient(w*.49,h*.46,15,w*.49,h*.46,Math.max(w,h)*.8);haze.addColorStop(0,'#5b5540');haze.addColorStop(.26,'#393b30');haze.addColorStop(.64,'#252b24');haze.addColorStop(1,'#111613');ctx.fillStyle=haze;ctx.fillRect(0,0,w,h);
    const radius=Math.ceil(Math.max(w/56,h/28)/2)+3;
    for(let i=-radius;i<=radius;i++)for(let j=-radius;j<=radius;j++){
      const p=project(camera.x+i,camera.y+j);if(p.x< -70||p.x>w+70||p.y<45||p.y>h+60)continue;
      const variation=((Math.abs(i*17+j*31)%7)/100);const green=['#3c4032','#353b31','#3b3d30','#414234','#34392f','#424233','#393c31'][Math.abs((i*7+j*11)%7)];
      ctx.beginPath();ctx.moveTo(p.x,p.y-14);ctx.lineTo(p.x+29,p.y);ctx.lineTo(p.x,p.y+14);ctx.lineTo(p.x-29,p.y);ctx.closePath();ctx.fillStyle=green;ctx.fill();ctx.strokeStyle='rgba(185,173,124,.055)';ctx.lineWidth=.6;ctx.stroke();
      if((i*13+j*23)%11===0){const speck=((Math.abs(i*31+j*19)%17)/17-.5);ctx.fillStyle=`rgba(179,151,98,${.04+variation})`;ctx.beginPath();ctx.ellipse(p.x+speck*24,p.y+speck*6,2+Math.abs(speck)*4,1.3,0,0,TAU);ctx.fill();}
    }
    // Path of trampled ash crossing the playable clearing.
    ctx.save();ctx.globalAlpha=.12;ctx.strokeStyle='#b8a678';ctx.lineWidth=44;ctx.lineCap='round';ctx.beginPath();for(let i=-18;i<=18;i++){const p=project(i,Math.sin(i*.19)*2.1+1.5);if(i===-18)ctx.moveTo(p.x,p.y);else ctx.lineTo(p.x,p.y);}ctx.stroke();ctx.restore();
    // Fine drifting ground wisps.
    for(let i=0;i<11;i++){const x=((i*197+elapsed*9)% (w+120))-60,y=(h*.27+(i*83% (h*.5)));ctx.fillStyle=`rgba(190,185,158,${.012+Math.sin(elapsed+i)*.008})`;ctx.beginPath();ctx.ellipse(x,y,38,5,-.1,0,TAU);ctx.fill();}
  }
  function drawTree(o){const p=project(o.x,o.y);if(p.x< -90||p.x>innerWidth+90||p.y< -160||p.y>innerHeight+100)return;const s=o.size;const sway=Math.sin(elapsed*.8+o.sway)*1.5;
    ctx.fillStyle='#080b09aa';ctx.beginPath();ctx.ellipse(p.x+3,p.y+1,19*s,8*s,0,0,TAU);ctx.fill();
    if(o.type==='rock'){ctx.fillStyle=['#45463b','#515044','#373d36','#5a5141'][o.tone];ctx.beginPath();ctx.moveTo(p.x-13*s,p.y-4*s);ctx.lineTo(p.x-9*s,p.y-17*s);ctx.lineTo(p.x+3*s,p.y-21*s);ctx.lineTo(p.x+15*s,p.y-10*s);ctx.lineTo(p.x+13*s,p.y);ctx.lineTo(p.x-8*s,p.y+1);ctx.closePath();ctx.fill();ctx.strokeStyle='#aba27a22';ctx.stroke();ctx.fillStyle='#a89b7622';ctx.beginPath();ctx.moveTo(p.x-8*s,p.y-15*s);ctx.lineTo(p.x+3*s,p.y-19*s);ctx.lineTo(p.x+1*s,p.y-5*s);ctx.closePath();ctx.fill();return;}
    if(o.type==='stump'){ctx.fillStyle='#44382b';ctx.fillRect(p.x-6*s,p.y-24*s,12*s,23*s);ctx.fillStyle='#766043';ctx.beginPath();ctx.ellipse(p.x,p.y-23*s,7*s,3*s,0,0,TAU);ctx.fill();ctx.fillStyle='#42372a';ctx.beginPath();ctx.ellipse(p.x,p.y-24*s,5*s,2*s,0,0,TAU);ctx.fill();return;}
    // Trunk and multiple overlapping crowns create an illustrated 3D silhouette.
    ctx.fillStyle='#30291e';ctx.beginPath();ctx.moveTo(p.x-6*s,p.y);ctx.lineTo(p.x-4*s,p.y-41*s);ctx.lineTo(p.x+2*s,p.y-54*s);ctx.lineTo(p.x+7*s,p.y-2*s);ctx.closePath();ctx.fill();ctx.strokeStyle='#88734e36';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(p.x-1*s,p.y-8*s);ctx.lineTo(p.x+1*s,p.y-46*s);ctx.stroke();
    const crowns=[[-8,-47,20,'#202920'],[8,-50,20,'#293126'],[-2,-67,22,'#20271f'],[11,-72,16,'#303326'],[-14,-64,15,'#343326'],[0,-84,14,'#252b22']];
    crowns.forEach(([ox,oy,r,c],k)=>{ctx.fillStyle=c;ctx.beginPath();ctx.ellipse(p.x+ox*s+sway*(k/5),p.y+oy*s,r*s,r*.83*s,0,0,TAU);ctx.fill();ctx.fillStyle=`rgba(158,139,92,${.08+o.tone*.012})`;ctx.beginPath();ctx.ellipse(p.x+(ox-4)*s+sway,p.y+(oy-5)*s,r*.48*s,r*.33*s,-.4,0,TAU);ctx.fill();});
    // ember pinpricks buried among the leaves
    if(o.tone===0){ctx.fillStyle='#d2a26155';ctx.beginPath();ctx.arc(p.x+10*s,p.y-54*s,1.3,0,TAU);ctx.fill();}
  }
  function drawEnemy(e){const p=project(e.x,e.y);if(p.x< -80||p.x>innerWidth+80||p.y< -100||p.y>innerHeight+100)return;const bob=Math.sin(elapsed*3+e.walk)*3,opacity=e.dead?clamp(e.fade,0,1):1;
    ctx.save();ctx.globalAlpha=opacity;ctx.fillStyle='#07090788';ctx.beginPath();ctx.ellipse(p.x,p.y+1,16,6,0,0,TAU);ctx.fill();
    if(e.type==='wraith'){
      ctx.shadowColor='#9ed3d9';ctx.shadowBlur=e.hit?30:14;const glow=ctx.createRadialGradient(p.x,p.y-28+bob,2,p.x,p.y-28+bob,28);glow.addColorStop(0,e.hit?'#e7fff0':'#b8e3dc');glow.addColorStop(.25,'#78a9a8');glow.addColorStop(1,'rgba(49,104,108,0)');ctx.fillStyle=glow;ctx.beginPath();ctx.ellipse(p.x,p.y-27+bob,22,32,0,0,TAU);ctx.fill();ctx.shadowBlur=0;
      ctx.fillStyle=e.hit?'#f0f3db':'#b2d8d1';ctx.beginPath();ctx.ellipse(p.x,p.y-30+bob,9,13,0,0,TAU);ctx.fill();ctx.fillStyle='#2d3b39';ctx.beginPath();ctx.arc(p.x-3,p.y-31+bob,1.5,0,TAU);ctx.arc(p.x+3,p.y-31+bob,1.5,0,TAU);ctx.fill();
      ctx.fillStyle='#729998';ctx.beginPath();ctx.moveTo(p.x-12,p.y-15+bob);ctx.quadraticCurveTo(p.x-6,p.y-1+Math.sin(elapsed*5+e.walk)*4,p.x-8,p.y+4);ctx.lineTo(p.x+3,p.y-7+bob);ctx.lineTo(p.x+12,p.y+3);ctx.lineTo(p.x+8,p.y-18+bob);ctx.closePath();ctx.fill();
    }else{
      ctx.fillStyle='#585344';ctx.beginPath();ctx.ellipse(p.x,p.y-24+bob,11,16,.12,0,TAU);ctx.fill();ctx.fillStyle='#33362e';ctx.beginPath();ctx.ellipse(p.x,p.y-41+bob,8,9,0,0,TAU);ctx.fill();ctx.fillStyle='#d17d50';ctx.shadowColor='#db6546';ctx.shadowBlur=8;ctx.fillRect(p.x-4,p.y-43+bob,2,2);ctx.fillRect(p.x+3,p.y-43+bob,2,2);ctx.shadowBlur=0;ctx.fillStyle='#4b4537';ctx.fillRect(p.x-10,p.y-15+bob,5,16);ctx.fillRect(p.x+5,p.y-15+bob,5,16);
    }
    if(!e.dead){const bw=29,bh=3;ctx.fillStyle='#0c0d0a';ctx.fillRect(p.x-bw/2,p.y-60+bob,bw,bh);ctx.fillStyle=e.hp/e.maxHp<.35?'#c9493b':'#b66a55';ctx.fillRect(p.x-bw/2,p.y-60+bob,bw*clamp(e.hp/e.maxHp,0,1),bh);}
    ctx.restore();
  }
  function drawPlayer(){const p=project(player.x,player.y);const bob=Math.sin(player.walk*8)*1.5,face=player.dir;
    ctx.fillStyle='#080906ad';ctx.beginPath();ctx.ellipse(p.x,p.y+3,18,8,0,0,TAU);ctx.fill();
    // Footstep ring and selective warm edge light.
    if(player.walk>0){ctx.strokeStyle=`rgba(205,184,129,${.14+Math.sin(elapsed*7)*.07})`;ctx.lineWidth=1;ctx.beginPath();ctx.ellipse(p.x,p.y+2,21,9,0,0,TAU);ctx.stroke();}
    ctx.save();ctx.translate(p.x,p.y+bob);ctx.rotate(face*.1);
    // travel-worn cloak
    ctx.fillStyle='#572f29';ctx.beginPath();ctx.moveTo(-9,-32);ctx.quadraticCurveTo(-20,-20,-12,-3);ctx.lineTo(-2,-7);ctx.lineTo(9,-2);ctx.quadraticCurveTo(13,-18,7,-31);ctx.closePath();ctx.fill();ctx.fillStyle='#7d4032';ctx.beginPath();ctx.moveTo(-4,-30);ctx.quadraticCurveTo(-12,-19,-8,-8);ctx.lineTo(0,-11);ctx.lineTo(3,-30);ctx.closePath();ctx.fill();
    // legs + worn boots
    ctx.strokeStyle='#28251f';ctx.lineWidth=5;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(-4,-12);ctx.lineTo(-6,-2);ctx.moveTo(4,-12);ctx.lineTo(7,-2);ctx.stroke();ctx.strokeStyle='#806445';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(-7,-3);ctx.lineTo(-10,-1);ctx.moveTo(7,-3);ctx.lineTo(10,-1);ctx.stroke();
    // leather and iron torso
    ctx.fillStyle='#343735';ctx.beginPath();ctx.moveTo(-8,-33);ctx.lineTo(7,-33);ctx.lineTo(10,-15);ctx.lineTo(-8,-13);ctx.closePath();ctx.fill();ctx.fillStyle='#665945';ctx.beginPath();ctx.moveTo(-7,-30);ctx.lineTo(1,-31);ctx.lineTo(2,-16);ctx.lineTo(-6,-17);ctx.closePath();ctx.fill();ctx.strokeStyle='#aa8b56';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(-4,-27);ctx.lineTo(7,-24);ctx.stroke();
    // hood + face
    ctx.fillStyle='#282923';ctx.beginPath();ctx.ellipse(0,-38,8,9,0,0,TAU);ctx.fill();ctx.fillStyle='#c19b70';ctx.beginPath();ctx.ellipse(1,-37,4.2,5.2,.1,0,TAU);ctx.fill();ctx.fillStyle='#22211c';ctx.beginPath();ctx.moveTo(-8,-38);ctx.quadraticCurveTo(0,-53,9,-38);ctx.lineTo(6,-40);ctx.lineTo(-7,-39);ctx.closePath();ctx.fill();
    // sword hand and blade
    const swing=player.attack>0?Math.sin((.36-player.attack)/.36*Math.PI)*.9:0;ctx.save();ctx.translate(8,-22);ctx.rotate(-.8-swing);ctx.strokeStyle='#42362d';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(1,-8);ctx.stroke();ctx.strokeStyle='#d1c8b1';ctx.lineWidth=2.3;ctx.beginPath();ctx.moveTo(1,-8);ctx.lineTo(1,-25);ctx.stroke();ctx.strokeStyle='#8c7957';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(-3,-8);ctx.lineTo(5,-8);ctx.stroke();ctx.restore();ctx.restore();
    if(player.invuln>0){ctx.strokeStyle=`rgba(212,188,126,${player.invuln})`;ctx.lineWidth=1;ctx.beginPath();ctx.ellipse(p.x,p.y-19,25,34,0,0,TAU);ctx.stroke();}
  }
  function drawDrops(){for(const d of drops){const p=project(d.x,d.y),c=rarityColor(d.rarity);d.time+=.016;const bob=Math.sin(elapsed*3+d.time)*3;ctx.save();ctx.shadowColor=c;ctx.shadowBlur=13;ctx.fillStyle=c;ctx.globalAlpha=.72+.25*Math.sin(elapsed*5+d.time);ctx.beginPath();ctx.arc(p.x,p.y-5+bob,4.2,0,TAU);ctx.fill();ctx.shadowBlur=0;ctx.fillStyle='#f0ddba';ctx.font='10px sans-serif';ctx.textAlign='center';ctx.fillText(d.icon,p.x,p.y-12+bob);ctx.restore();}
  }
  function drawEffects(){for(const part of particles){const p=project(part.x,part.y);ctx.globalAlpha=clamp(part.life/part.max,0,1);ctx.fillStyle=part.color;ctx.shadowColor=part.color;ctx.shadowBlur=6;ctx.beginPath();ctx.arc(p.x,p.y-18,part.size,0,TAU);ctx.fill();}ctx.globalAlpha=1;ctx.shadowBlur=0;
    if(target&&dist(player,target)>.6){const p=project(target.x,target.y);ctx.strokeStyle='#dfc482aa';ctx.lineWidth=1.4;ctx.beginPath();ctx.ellipse(p.x,p.y,8,4,0,0,TAU);ctx.stroke();ctx.beginPath();ctx.moveTo(p.x,p.y-9);ctx.lineTo(p.x,p.y-4);ctx.moveTo(p.x,p.y+4);ctx.lineTo(p.x,p.y+9);ctx.stroke();}
  }
  function update(dt){
    elapsed+=dt;if(toastTimer>0){toastTimer-=dt;if(toastTimer<=0)ui.toast.classList.remove('show');}if(paused||!opened)return;
    player.attack=Math.max(0,player.attack-dt);player.hit=Math.max(0,player.hit-dt);player.invuln=Math.max(0,player.invuln-dt);player.mana=Math.min(player.maxMana,player.mana+dt*2.7);
    let vx=0,vy=0;if(held.KeyW||held.ArrowUp){vx-=1;vy-=1;}if(held.KeyS||held.ArrowDown){vx+=1;vy+=1;}if(held.KeyA||held.ArrowLeft){vx-=1;vy+=1;}if(held.KeyD||held.ArrowRight){vx+=1;vy-=1;}
    if(vx||vy){target=null;attackTarget=null;const l=Math.hypot(vx,vy);vx/=l;vy/=l;player.x=clamp(player.x+vx*5.2*dt,world.min,world.max);player.y=clamp(player.y+vy*5.2*dt,world.min,world.max);player.dir=Math.atan2(vy,vx);player.walk+=dt;}
    // Click-to-move also handles closing distance for melee; the hero stops at weapon range.
    if(attackTarget&&!attackTarget.dead){const d=dist(player,attackTarget);if(d>2.05){const dx=(attackTarget.x-player.x)/d,dy=(attackTarget.y-player.y)/d;player.x+=dx*Math.min(d-1.8,5.1*dt);player.y+=dy*Math.min(d-1.8,5.1*dt);player.walk+=dt;player.dir=Math.atan2(dy,dx);}else if(player.attack<=0)strike(attackTarget);}
    else if(target){const dx=target.x-player.x,dy=target.y-player.y,d=Math.hypot(dx,dy);if(d>.22){player.x+=dx/d*Math.min(d,5.1*dt);player.y+=dy/d*Math.min(d,5.1*dt);player.walk+=dt;player.dir=Math.atan2(dy,dx);}else target=null;}
    for(const e of enemies){if(e.dead){e.fade-=dt*1.1;continue;}e.hit=Math.max(0,e.hit-dt);e.attack-=dt;e.walk+=dt;const d=dist(player,e);if(d<10){e.notice=true;if(d>1.8){const dx=(player.x-e.x)/d,dy=(player.y-e.y)/d;e.x+=dx*(e.type==='husk'?1.5:1.9)*dt;e.y+=dy*(e.type==='husk'?1.5:1.9)*dt;e.dir=Math.atan2(dy,dx);}else if(e.attack<=0){e.attack=e.type==='husk'?1.45:1.8;if(player.invuln<=0){player.hp-=e.type==='husk'?9:7;player.hit=.2;player.invuln=.45;addParticles(player.x,player.y,7,'#c45b4b',1.8);tone(90,.12,'sawtooth');if(player.hp<=0){player.hp=player.maxHp;player.x=0;player.y=0;player.gold=Math.max(0,player.gold-10);notify('Caíste en combate. Regresas al sendero.');}updateUI();}}}}
    for(let i=drops.length-1;i>=0;i--){if(dist(player,drops[i])<1.6){addDropToInventory(drops[i]);drops.splice(i,1);}}
    for(let i=particles.length-1;i>=0;i--){const a=particles[i];a.life-=dt;a.x+=a.vx*dt;a.y+=a.vy*dt;if(a.life<=0)particles.splice(i,1);}
    camera.x+=(player.x-camera.x)*Math.min(1,dt*4);camera.y+=(player.y-camera.y)*Math.min(1,dt*4);lootFlash=Math.max(0,lootFlash-dt);
  }
  function render(){const w=innerWidth,h=innerHeight;ctx.clearRect(0,0,w,h);drawGround();const drawables=[...obstacles.map(o=>({kind:'obstacle',o,depth:o.x+o.y})),...enemies.map(e=>({kind:'enemy',e,depth:e.x+e.y})),...drops.map(d=>({kind:'drop',d,depth:d.x+d.y}))];drawables.sort((a,b)=>a.depth-b.depth);for(const d of drawables){if(d.kind==='obstacle')drawTree(d.o);else if(d.kind==='enemy')drawEnemy(d.e);else drawDropsOne(d.d);}drawEffects();drawPlayer();
    // Distant crows and drifting embers, restrained to keep the silhouette readable.
    for(let i=0;i<5;i++){const x=((i*247+elapsed*(i%2?7:-5))%(w+80))-40,y=h*.23+(i*61%Math.max(1,h*.26));ctx.strokeStyle=`rgba(18,20,17,${.33+Math.sin(elapsed*3+i)*.15})`;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x-4,y);ctx.quadraticCurveTo(x,y-4-Math.sin(elapsed*4+i)*2,x+4,y);ctx.stroke();}
  }
  function drawDropsOne(d){const p=project(d.x,d.y),c=rarityColor(d.rarity),bob=Math.sin(elapsed*3+d.time)*3;d.time+=.016;ctx.save();ctx.shadowColor=c;ctx.shadowBlur=13;ctx.fillStyle=c;ctx.globalAlpha=.72+.25*Math.sin(elapsed*5+d.time);ctx.beginPath();ctx.arc(p.x,p.y-5+bob,4.2,0,TAU);ctx.fill();ctx.shadowBlur=0;ctx.fillStyle='#f0ddba';ctx.font='10px sans-serif';ctx.textAlign='center';ctx.fillText(d.icon,p.x,p.y-12+bob);ctx.restore();}
  function frame(now){const dt=Math.min(.04,(now-last)/1000||.016);last=now;update(dt);render();requestAnimationFrame(frame);}
  requestAnimationFrame(frame);
  canvas.addEventListener('contextmenu',e=>e.preventDefault());
  canvas.addEventListener('pointermove',e=>{pointer={x:e.clientX,y:e.clientY};});
  canvas.addEventListener('pointerdown',e=>{if(!opened||paused)return;const enemy=findEnemyAt(e.clientX,e.clientY);if(e.button===2){if(enemy){attackTarget=enemy;target=null;}else setTarget(...Object.values(unproject(e.clientX,e.clientY)));}else if(e.button===0){if(enemy){attackTarget=enemy;target=null;player.dir=Math.atan2(enemy.y-player.y,enemy.x-player.x);if(dist(player,enemy)<2.4&&player.attack<=0)strike(enemy);}else{const near=closestEnemy(2.4);if(near){attackTarget=near;target=null;if(player.attack<=0)strike(near);}else{const pos=unproject(e.clientX,e.clientY);if(pos.y>-4) setTarget(pos.x,pos.y);}}}});
  addEventListener('keydown',e=>{if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();held[e.code]=true;if(e.repeat)return;switch(e.code){case'KeyQ':useSkill('dash');break;case'KeyR':useSkill('nova');break;case'KeyE':useSkill('heal');break;case'Digit1':usePotion();break;case'KeyI':openPanel('inventory');break;case'Escape':closePanel();ui.helpOverlay.classList.remove('open');break;}});
  addEventListener('keyup',e=>{held[e.code]=false;});
  document.querySelectorAll('.skill').forEach(b=>b.addEventListener('click',()=>{document.querySelectorAll('.skill').forEach(x=>x.classList.remove('selected'));b.classList.add('selected');useSkill(b.dataset.skill);}));
  document.querySelector('#potionBtn').onclick=usePotion;
  document.querySelector('#beginBtn').onclick=()=>{ui.intro.classList.remove('open');opened=true;notify('El sendero aguarda.');};
  document.querySelector('#helpBtn').onclick=()=>ui.helpOverlay.classList.add('open');
  document.querySelector('#closeHelp').onclick=()=>ui.helpOverlay.classList.remove('open');document.querySelector('#gotIt').onclick=()=>ui.helpOverlay.classList.remove('open');
  document.querySelector('#closePanel').onclick=closePanel;ui.panelOverlay.addEventListener('click',e=>{if(e.target===ui.panelOverlay)closePanel();});
  document.querySelector('#inventoryBtn').onclick=()=>openPanel('inventory');document.querySelector('#charBtn').onclick=()=>openPanel('character');document.querySelector('#mapBtn').onclick=()=>openPanel('map');
  document.querySelector('#soundBtn').onclick=e=>{soundOn=!soundOn;e.currentTarget.textContent=soundOn?'♫':'♩';e.currentTarget.title=soundOn?'Sonido activado':'Sonido desactivado';if(soundOn)tone(520,.12,'sine');};
  document.querySelectorAll('#mobileControls button').forEach(btn=>{const key={up:'KeyW',down:'KeyS',left:'KeyA',right:'KeyD'}[btn.dataset.mobile];if(key){btn.addEventListener('pointerdown',e=>{e.preventDefault();held[key]=true;});for(const ev of ['pointerup','pointerleave','pointercancel'])btn.addEventListener(ev,()=>held[key]=false);}else btn.addEventListener('pointerdown',e=>{e.preventDefault();const enemy=closestEnemy(4);if(enemy){attackTarget=enemy;target=null;if(dist(player,enemy)<2.4)strike(enemy);}else useSkill('nova');});});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)held={};});
  updateUI();ui.intro.classList.add('open');
})();
