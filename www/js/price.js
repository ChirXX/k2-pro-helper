/* Инструменты → Цена печати: STL (вес и время оцениваются) или G-code (берутся точные).
   Файл разбирается на телефоне и никуда не отправляется. Цены — те же k2calc, что и в журнале. */
const PO_DEF={mat:'PLA',lh:.2,walls:2,infill:15,speed:'fast',support:true,side:0,scale:100,n:1};
const PV={file:null,T:null,gc:null,est:null,err:'',busy:false,manual:false,ex:{g:'',h:'',m:''}};
const poGet=()=>({...PO_DEF,...store.get('k2price',{})});
const loc=(v,d=1)=>v.toLocaleString('ru-RU',{maximumFractionDigits:d});
const pField=(l,id,v,ph='')=>`<div><label for="${id}">${l}</label><input class="f" type="number" inputmode="decimal" min="0" step="any" id="${id}" value="${v}" ${ph!==''?`placeholder="${ph}"`:''}></div>`;
const pSel=(l,id,list,cur)=>`<div><label for="${id}">${l}</label><select class="f" id="${id}">${list.map(([v,t])=>`<option value="${v}" ${String(v)===String(cur)?'selected':''}>${t}</option>`).join('')}</select></div>`;

function renderPrice(){
  const box=$('price');if(!box)return;
  const has=PV.T||PV.gc||PV.manual,o=poGet(),p=jPrice();
  const pick=`<input type="file" id="pp-file" hidden>`;
  if(!has){
    box.innerHTML=`${pick}<div class="card pp-start"><b>Цена печати</b><p>Загрузи модель, и я посчитаю вес, время, электричество и цену с твоей наценкой.</p>
      ${PV.err?`<div class="warn">${esc(PV.err)}</div>`:''}
      <button class="btn" data-pp="pick" ${PV.busy?'disabled':''}>${PV.busy?'Считаю…':ic('package-open')+'Загрузить STL'}</button>
      <button class="btn2 quiet" data-pp="manual">Ввести вес и время вручную</button></div>`;return;
  }
  // раскрытые разделы остаются раскрытыми после перерисовки
  const open=k=>{const d=$('pp-'+k);return d?d.open:k==='mine'&&!store.get('k2priceOk',false)||k==='exact'&&PV.manual};
  const [om,os,ox]=['mine','set','exact'].map(k=>open(k)?'open':'');
  const sum=(i,t)=>`<summary>${ic(i)}<b>${t}</b>${ic('chevron-right')}</summary>`;
  box.innerHTML=`${pick}<div class="card pp">
    <div class="pp-top">${PV.T?'<canvas id="pp-cv" width="320" height="320" aria-hidden="true"></canvas>':`<span class="pp-ico">${ic(PV.gc?'layers':'calculator')}</span>`}
      <div class="pp-n"><b>${PV.file?esc(PV.file):'Цена печати'}</b><span id="pp-dim"></span>
        <button class="reset" data-pp="pick">${ic('package-open')}${PV.file?'Другой файл':'Загрузить STL'}</button></div></div>
    <div id="pp-out" aria-live="polite"></div>
    <details id="pp-mine" ${om}>${sum('tag','Мои цены и наценка')}<div class="fgrid">
      ${pField('Моя наценка, %','pp-mark',p.mark)}${pField(`${esc(o.mat)}, за 1 кг`,'pp-kg',kgPrice(p,o.mat))}
      ${pField('Цена за кВт·ч','pp-kwh',p.kwh)}${pField('Мощность на PLA, Вт','pp-watt',p.watt)}
      ${pField('Час работы принтера','pp-hour',p.hour)}<div><label for="pp-cur">Валюта</label><input class="f" id="pp-cur" value="${esc(p.cur)}"></div></div>
      <p class="sub">«Час работы принтера» — плата за время: износ, ремонт, твоё внимание. При 0 время влияет только на электричество.</p></details>
    <details id="pp-set" ${os}>${sum('settings-2','Материал и настройки печати')}<div class="fgrid">
      ${pSel('Материал','pp-mat',J_MATS.map(([m])=>[m,m]),o.mat)}${pField('Сколько штук','pp-n',o.n)}
      ${PV.T?pSel('Высота слоя','pp-lh',[.08,.12,.16,.2,.24,.28].map(x=>[x,loc(x,2)+' мм']),o.lh)+pField('Стенок','pp-walls',o.walls)
        +pField('Заполнение, %','pp-infill',o.infill)+pSel('Поддержки','pp-support',[[true,'Где нужны'],[false,'Без поддержек']],o.support)
        +pSel('Принтер','pp-speed',Object.entries(EST_SPEED).map(([k,s])=>[k,s.n]),o.speed)+pSel('Положение','pp-side',[[0,'Как в файле'],[1,'Повернуть вперёд'],[2,'Повернуть набок']],o.side)
        +pField('Масштаб, %','pp-scale',o.scale):''}</div></details>
    ${PV.gc?'':`<details id="pp-exact" ${ox}>${sum('list-checks',PV.manual?'Вес и время':'Точные данные из слайсера')}<div class="fgrid">
      ${pField('Вес одной штуки, г','pp-xg',PV.ex.g)}<div></div>${pField('Часов на одну','pp-xh',PV.ex.h)}${pField('Минут','pp-xm',PV.ex.m)}</div>
      ${PV.manual?'':'<p class="sub">Если уже нарезал модель, впиши вес и время отсюда: они заменят мою оценку.</p>'}</details>`}
    </div>`;
  estRun();drawMesh();
}
// оценка модели: пересчитывать только когда меняется модель или настройки, а не цены
function estRun(){
  PV.err='';
  if(PV.T)try{const o=poGet(),M=placeMesh(PV.T,+o.side,Math.max(.01,o.scale/100));PV.M=M;
    PV.est=estimate(M,{lh:+o.lh,walls:Math.max(1,Math.round(o.walls)),infill:Math.min(100,o.infill)/100,mat:o.mat,dens:matOf(o.mat)[1],speed:o.speed,support:o.support});
  }catch(e){PV.est=null;PV.err=e.message}
  priceOut();
}
function priceOut(){
  const out=$('pp-out');if(!out)return;
  const o=poGet(),p=jPrice(),n=Math.max(1,Math.round(o.n)||1),x=PV.ex,E=PV.est;
  const exT=(+x.h||0)*3600+(+x.m||0)*60,prep=E?(EST_SPEED[o.speed]||EST_SPEED.fast).prep:0;
  const g1=x.g!==''?+x.g||0:PV.gc?PV.gc.g||mmToG(PV.gc.mm,o.mat):E?E.g:0;
  const sec=exT?exT*n:PV.gc?PV.gc.sec*n:E?E.sec*n+prep:0,g=g1*n;
  if(PV.err||!(g>0||sec>0)){out.innerHTML=`<div class="warn">${esc(PV.err||'Впиши вес и время ниже, и появится цена.')}</div>`;$('pp-dim').textContent='';return}
  const c=costOf({g,sec,mat:o.mat},p),m=v=>money(v,p.cur),guess=!!E&&(x.g===''||!exT);
  const warns=[];
  if(E){
    const S=E.size,mx=Math.max(...S);
    $('pp-dim').textContent=S.map(v=>loc(v,mx<10?1:0)).join(' × ')+' мм';
    if(mx<3)warns.push('Модель меньше 3 мм. Похоже, файл сохранён в других единицах: для дюймов поставь масштаб 2540 %, для сантиметров 1000 %.');
    if(mx>300)warns.push('Модель больше 300 мм и целиком на стол K2 Pro не поместится.');
    if(E.open)warns.push('В модели есть дыры, поэтому вес может быть посчитан неверно. Проверь её в слайсере.');
  }else $('pp-dim').textContent=PV.gc?'вес и время из слайсера':'';
  if(!g)warns.push('Вес неизвестен, пластик не учтён.');if(!sec)warns.push('Время неизвестно, электричество не учтено.');
  if(!p.mark&&!p.hour)warns.push('Наценка пока 0 %, поэтому цена равна себестоимости. Укажи свою ниже.');
  const a=guess?'≈ ':'';
  out.innerHTML=`<div class="pp-price"><span>Цена${n>1?` за ${n} шт.`:''}</span><b>${m(c.price)}</b>${n>1?`<small>${m(c.price/n)} за штуку</small>`:''}</div>
    <div class="stats pp-st"><div class="stat"><small>Время</small><b>${a}${tfmt(sec)}</b></div><div class="stat"><small>Пластик</small><b>${a}${grams(g)}</b></div><div class="stat"><small>Свет</small><b>${a}${kwhTxt(c.kwh)}</b></div></div>
    <div class="res"><div><span>Пластик ${esc(o.mat)}</span><b>${m(c.plastic)}</b></div><div><span>Электричество</span><b>${m(c.power)}</b></div>
      ${c.work?`<div><span>Работа принтера</span><b>${m(c.work)}</b></div>`:''}<div><span>Себестоимость</span><b>${m(c.self)}</b></div><div><span>Наценка ${loc(p.mark)} %</span><b>${m(c.mark)}</b></div></div>
    ${warns.map(w=>`<div class="warn">${w}</div>`).join('')}
    ${guess?`<p class="sub">Вес и время оценены по форме модели${E.supG>.5?`, поддержки ≈ ${grams(E.supG*n)}`:''}. Слайсер может показать на 10–25 % другое. Для точной цены загрузи нарезанный G-code или впиши его цифры.</p>`:''}`;
}

/* ---------- картинка модели: изометрия с z-буфером ---------- */
function drawMesh(){
  const cv=$('pp-cv');if(!cv||!PV.M)return;
  const {T,size:[sx,sy,sz]}=PV.M,W=cv.width,ctx=cv.getContext('2d'),im=ctx.createImageData(W,W),Z=new Float32Array(W*W).fill(-1e9);
  const rgb=getComputedStyle(document.documentElement).getPropertyValue('--acc').split(',').map(Number);
  const c=Math.cos(-.6),s=Math.sin(-.6),ct=Math.cos(.5),st=Math.sin(.5),k=W*.94/Math.hypot(sx,sy,sz);
  const P=new Float32Array(9);
  for(let i=0;i<T.length;i+=9){
    for(let j=0;j<9;j+=3){const x=T[i+j]-sx/2,y=T[i+j+1]-sy/2,z=T[i+j+2]-sz/2,X=x*c-y*s,Y=x*s+y*c;
      P[j]=W/2+X*k;P[j+1]=W/2-(z*ct+Y*st)*k;P[j+2]=(z*st-Y*ct)*k}
    const ux=P[3]-P[0],uy=P[4]-P[1],uz=P[5]-P[2],vx=P[6]-P[0],vy=P[7]-P[1],vz=P[8]-P[2],D=ux*vy-uy*vx;if(Math.abs(D)<1e-9)continue;
    let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=D;const l=Math.hypot(nx,ny,nz)*(nz<0?-1:1);nx/=l;ny/=l;nz/=l;
    const q=.35+.65*Math.max(0,nx*-.35+ny*-.6+nz*.72);
    const x0=Math.max(0,Math.ceil(Math.min(P[0],P[3],P[6]))),x1=Math.min(W-1,Math.floor(Math.max(P[0],P[3],P[6]))),y0=Math.max(0,Math.ceil(Math.min(P[1],P[4],P[7]))),y1=Math.min(W-1,Math.floor(Math.max(P[1],P[4],P[7])));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const px=x-P[0],py=y-P[1],a=(px*vy-py*vx)/D,b=(ux*py-uy*px)/D;if(a<-.001||b<-.001||a+b>1.001)continue;
      const z=P[2]+a*uz+b*vz,o=y*W+x;if(z<=Z[o])continue;Z[o]=z;
      im.data[o*4]=rgb[0]*q;im.data[o*4+1]=rgb[1]*q;im.data[o*4+2]=rgb[2]*q;im.data[o*4+3]=255;
    }
  }
  ctx.putImageData(im,0,0);
}

/* ---------- события ---------- */
async function priceFile(f){
  Object.assign(PV,{T:null,gc:null,est:null,M:null,err:'',busy:true,manual:false,file:f.name,ex:{g:'',h:'',m:''}});renderPrice();
  await new Promise(r=>setTimeout(r,30)); // дать показать «Считаю…»
  try{
    if(f.size>250e6)throw new Error('Файл больше 250 МБ — телефон такой не осилит. Упрости модель.');
    if(/\.(3mf|obj|step|stp)$/i.test(f.name))throw new Error('Этот формат пока не читаю. Экспортируй модель в STL.');
    if(/\.(gcode|gco|g)$/i.test(f.name)){
      const txt=await f.slice(0,3e5).text()+(f.size>3e5?'\n'+await f.slice(Math.max(3e5,f.size-6e5)).text():''),G=parseGcode(txt);
      if(!G.sec&&!G.g&&!G.mm)throw new Error('В этом G-code слайсер не записал вес и время.');
      const m=J_MATS.find(([m])=>G.type.toUpperCase().startsWith(m.split(' ')[0]));
      if(m)store.set('k2price',{...poGet(),mat:m[0]});PV.gc=G;
    }else PV.T=parseSTL(await f.arrayBuffer());
    store.set('k2price',{...poGet(),scale:100,side:0,n:1}); // это про конкретную модель, а не привычка
  }catch(e){PV.err=e.message||'Не получилось прочитать файл';PV.file=null}
  PV.busy=false;renderPrice();buzz(10);
}
$('price').addEventListener('click',e=>{
  const b=e.target.closest('[data-pp]');if(!b)return;
  if(b.dataset.pp==='pick')$('pp-file').click();
  else{PV.manual=true;PV.err='';renderPrice()}
});
let ppT;
$('price').addEventListener('input',e=>{
  const id=e.target.id,v=e.target.value,num=Math.max(0,+v||0);if(!id||id==='pp-file')return;
  const k=id.slice(3);
  if(k[0]==='x'){PV.ex[k[1]]=v;priceOut();return}
  if(['mark','kg','kwh','watt','hour','cur'].includes(k)){
    const c=store.get('k2calc',{}),mat=poGet().mat;
    if(k==='cur')c.cur=v.trim()||'€';else if(k==='kg'&&mat!=='PLA')c.kgm={...(c.kgm||{}),[mat]:num};else c[k]=num;
    store.set('k2calc',c);store.set('k2priceOk',true);priceOut();return}
  const o=poGet();
  o[k]=k==='mat'||k==='speed'?v:k==='support'?v==='true':num;
  if((k==='scale'||k==='n'||k==='walls')&&!num)return; // поле стёрли, чтобы вписать новое
  store.set('k2price',o);
  if(k==='mat'){renderPrice();return}
  if(k==='n'){priceOut();return}
  clearTimeout(ppT);ppT=setTimeout(()=>{estRun();if(k==='side')drawMesh()},200);
});
$('price').addEventListener('change',e=>{if(e.target.id==='pp-file'&&e.target.files[0])priceFile(e.target.files[0])});
renderPrice();
