/* Оценка печати по файлу: разбор STL / G-code, послойная прикидка веса и времени.
   Чистые функции без DOM. Коэффициенты времени подогнаны по PrusaSlicer с быстрым профилем (см. tests/). */
// скорости мм/с, ускорения мм/с², flow — предел хотэнда мм³/с
const EST_SPEED={
  fast:{n:'Быстрый: K2, K1, Bambu',outer:200,inner:300,fill:270,solid:250,first:50,aOuter:5000,a:12000,flow:18,layer:.9,min:6,prep:360},
  mid:{n:'Средний: Ender-3 V3, Klipper',outer:120,inner:180,fill:200,solid:160,first:40,aOuter:2500,a:5000,flow:14,layer:1.1,min:8,prep:300},
  slow:{n:'Обычный: Ender 3, Prusa MK3',outer:30,inner:50,fill:60,solid:50,first:20,aOuter:500,a:1000,flow:9,layer:1.8,min:10,prep:300}};
// насколько пластик медленнее PLA: доля от предельного расхода и от скорости
const EST_MAT={'PLA':[1,1],'PETG':[.7,.8],'ABS':[.9,1],'ASA':[.9,1],'TPU':[.2,.35],'PC':[.6,.6],'PA (нейлон)':[.6,.7]};

/* ---------- разбор файлов ---------- */
// → Float32Array, по 9 чисел на треугольник
function parseSTL(buf){
  const dv=new DataView(buf),len=buf.byteLength;
  const n=len>=84?dv.getUint32(80,true):0;
  if(n>0&&84+n*50<=len){
    const T=new Float32Array(n*9);
    for(let i=0,o=84;i<n;i++,o+=50)for(let k=0;k<9;k++)T[i*9+k]=dv.getFloat32(o+12+k*4,true);
    return estCheck(T);
  }
  const head=new TextDecoder().decode(new Uint8Array(buf,0,Math.min(len,512)));
  if(!/^\s*solid/i.test(head))throw new Error(n>0?'Файл STL скачан не полностью':'Это не похоже на STL');
  const txt=new TextDecoder().decode(new Uint8Array(buf)),re=/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g,A=[];
  let m;while((m=re.exec(txt)))A.push(+m[1],+m[2],+m[3]);
  return estCheck(new Float32Array(A.slice(0,A.length-A.length%9)));
}
function estCheck(T){
  if(!T.length)throw new Error('В файле нет ни одного треугольника');
  for(let i=0;i<T.length;i++)if(!isFinite(T[i]))throw new Error('Файл STL повреждён');
  return T;
}
// готовый G-code: берём точные время и вес, которые записал слайсер
function parseGcode(txt){
  const t=txt.match(/;\s*(?:model printing time:[^\n]*?total estimated time|total estimated time|estimated printing time \(normal mode\))\s*[:=]\s*([^\n;]+)/i),c=txt.match(/^;TIME:(\d+)/m);
  let sec=c?+c[1]:0;
  if(t)for(const [,v,u] of t[1].matchAll(/(\d+)\s*([dhms])/g))sec+=v*{d:86400,h:3600,m:60,s:1}[u];
  const sum=s=>s.split(',').reduce((a,x)=>a+(parseFloat(x)||0),0);
  const one=re=>{const m=txt.match(re);return m?sum(m[1]):0};
  const g=one(/;\s*total filament used \[g\]\s*[:=]\s*([\d., ]+)/i)||one(/;\s*filament used \[g\]\s*[:=]\s*([\d., ]+)/i)||one(/;\s*total filament weight \[g\]\s*[:=]\s*([\d., ]+)/i);
  const mm=one(/;\s*filament used \[mm\]\s*[:=]\s*([\d., ]+)/i)||one(/;\s*total filament length \[mm\]\s*[:=]\s*([\d., ]+)/i)||one(/^;Filament used:\s*([\d., ]+)m/im)*1000;
  const ty=(txt.match(/;\s*filament_type\s*=\s*([^\n;,]+)/i)||[])[1];
  return {sec,g,mm,type:ty?ty.trim().replace(/"/g,''):''};
}

/* ---------- модель ---------- */
// side: 0 — как в файле, 1 — повернуть вокруг X, 2 — вокруг Y; scale — множитель
function placeMesh(T,side,scale){
  const R=new Float32Array(T.length),lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];
  for(let i=0;i<T.length;i+=3){
    let x=T[i]*scale,y=T[i+1]*scale,z=T[i+2]*scale;
    if(side===1)[y,z]=[-z,y];else if(side===2)[x,z]=[z,-x];
    R[i]=x;R[i+1]=y;R[i+2]=z;
    if(x<lo[0])lo[0]=x;if(y<lo[1])lo[1]=y;if(z<lo[2])lo[2]=z;if(x>hi[0])hi[0]=x;if(y>hi[1])hi[1]=y;if(z>hi[2])hi[2]=z;
  }
  for(let i=0;i<R.length;i+=3){R[i]-=lo[0];R[i+1]-=lo[1];R[i+2]-=lo[2]}
  // вывернутая модель (нормали внутрь) — отрицательный объём: разворачиваем треугольники
  let v=0;for(let i=0;i<R.length;i+=9)v+=R[i]*(R[i+4]*R[i+8]-R[i+5]*R[i+7])-R[i+1]*(R[i+3]*R[i+8]-R[i+5]*R[i+6])+R[i+2]*(R[i+3]*R[i+7]-R[i+4]*R[i+6]);
  if(v<0)for(let i=0;i<R.length;i+=9)for(let k=3;k<6;k++){const q=R[i+k];R[i+k]=R[i+k+3];R[i+k+3]=q}
  return {T:R,size:[hi[0]-lo[0],hi[1]-lo[1],hi[2]-lo[2]]};
}
// время прямого отрезка с разгоном и торможением
const moveT=(s,v,a)=>s>=v*v/a?s/v+v/a:2*Math.sqrt(s/a);

/* M — из placeMesh; o: {lh, walls, infill (0..1), mat, dens, speed, support} → {g, sec, vol, support, open, layers} */
function estimate(M,o){
  const T=M.T,[sx,sy,H]=M.size,S=EST_SPEED[o.speed]||EST_SPEED.fast,[kq,kv]=EST_MAT[o.mat]||[1,1];
  if(!(H>0&&sx>0&&sy>0))throw new Error('Модель плоская — печатать нечего');
  const h=o.lh,w=.45,N=Math.max(1,Math.round(H/h)),K=Math.min(N,400),rep=N/K,dz=H/K;
  const area=new Float64Array(K),per=new Float64Array(K),solid=new Float64Array(K);
  const shell=Math.max(3,Math.ceil(.8/h)),W=o.walls*w,cell=Math.max(.4,Math.max(sx,sy)/160),gx=Math.ceil(sx/cell),gy=Math.ceil(sy/cell);
  const hc=[],hz=[],hd=[]; // пересечения вертикальных лучей с моделью — для поддержек
  let vol=0,surf=0,cx=0,cy=0,cz=0;
  for(let i=0;i<T.length;i+=9){
    const ax=T[i],ay=T[i+1],az=T[i+2],bx=T[i+3],by=T[i+4],bz=T[i+5],dx=T[i+6],dy=T[i+7],dzv=T[i+8];
    const ux=bx-ax,uy=by-ay,uz=bz-az,vx=dx-ax,vy=dy-ay,vz=dzv-az;
    let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const L=Math.hypot(nx,ny,nz);if(!(L>1e-12))continue;
    const ar=L/2;vol+=(ax*nx+ay*ny+az*nz)/6;surf+=ar;cx+=nx/2;cy+=ny/2;cz+=nz/2;nx/=L;ny/=L;nz/=L;
    const z0=Math.min(az,bz,dzv),z1=Math.max(az,bz,dzv),nh=Math.hypot(nx,ny);
    // контур слоя: длина и площадь
    if(nh>1e-6)for(let k=Math.max(0,Math.ceil(z0/dz-.5)),e=Math.min(K-1,Math.floor(z1/dz-.5));k<=e;k++){
      const z=(k+.5)*dz;let c=0,x0,y0,x1,y1;
      const cut=(px,py,pz,qx,qy,qz)=>{if((pz<z)!==(qz<z)){const t=(z-pz)/(qz-pz),X=px+t*(qx-px),Y=py+t*(qy-py);if(c++)x1=X,y1=Y;else x0=X,y0=Y}};
      cut(ax,ay,az,bx,by,bz);cut(bx,by,bz,dx,dy,dzv);cut(dx,dy,dzv,ax,ay,az);
      if(c!==2)continue;const s=Math.hypot(x1-x0,y1-y0);
      per[k]+=s;area[k]+=((x0+x1)/2*nx+(y0+y1)/2*ny)/nh*s/2;
    }
    // сплошные слои под верхними и над нижними поверхностями; крутые стенки закрыты периметрами
    const pr=ar*Math.abs(nz);
    if(pr>1e-9){
      const strip=nh>1e-6?h*Math.abs(nz)/nh:1e9,f=Math.max(0,1-W*.4/(shell*strip));
      if(f>0){
        const a=nz>0?z0-shell*h:z0,b=nz>0?z1:z1+shell*h,k0=Math.max(0,Math.floor(a/dz+1e-4)),k1=Math.max(k0,Math.min(K-1,Math.ceil(b/dz-1e-4)-1));
        const q=pr*f*shell/rep/(k1-k0+1);for(let k=Math.min(k0,K-1);k<=k1;k++)solid[k]+=q;
      }
      // лучи
      const X0=Math.max(0,Math.ceil(Math.min(ax,bx,dx)/cell-.5)),X1=Math.min(gx-1,Math.floor(Math.max(ax,bx,dx)/cell-.5));
      const Y0=Math.max(0,Math.ceil(Math.min(ay,by,dy)/cell-.5)),Y1=Math.min(gy-1,Math.floor(Math.max(ay,by,dy)/cell-.5));
      if(X0<=X1&&Y0<=Y1&&o.support!==false){
        const D=ux*vy-uy*vx;
        for(let j=Y0;j<=Y1;j++)for(let k=X0;k<=X1;k++){
          const px=(k+.5)*cell-ax,py=(j+.5)*cell-ay,s=(px*vy-py*vx)/D,t=(ux*py-uy*px)/D;
          if(s<0||t<0||s+t>1)continue;hc.push(j*gx+k);hz.push(az+s*uz+t*vz);hd.push(nz);
        }
      }
    }
  }
  const open=Math.hypot(cx,cy,cz)>surf*.01;
  // поддержки: от нависающей поверхности вниз до модели или стола
  let sup=0,supA=0;
  if(o.support!==false&&hc.length){
    const I=new Uint32Array(hc.length);for(let i=0;i<I.length;i++)I[i]=i;I.sort((a,b)=>hc[a]-hc[b]||hz[a]-hz[b]);
    for(let i=0;i<I.length;i++){const a=I[i];if(hd[a]>-.82||hz[a]<2*h)continue;
      const p=i?I[i-1]:-1,from=p>=0&&hc[p]===hc[a]?hz[p]:0,gap=hz[a]-from;if(gap>2*h){sup+=gap*cell*cell;supA+=cell*cell}}
    if(supA<8)sup=supA=0; // мелочь слайсер печатает мостом
  }
  // слои
  const cap=S.flow*kq,sp=(v,lw)=>Math.min(v*kv,cap/(lw*h));
  let mat=0,sec=0;
  for(let k=0;k<K;k++){
    const A=area[k],P=per[k];if(!(A>.01))continue;
    const wa=Math.min(A,W*P),inA=A-wa,first=k===0,so=first?inA:Math.min(inA,solid[k]),fi=inA-so;
    const f1=first&&rep===1?S.first/S.inner:1;
    const Lw=wa/w,Lo=Math.min(P,Lw),Li=Lw-Lo,run=Math.max(1.5,P/14),chord=Math.max(1,Math.PI*inA/P);
    const Ls=so/w,Lf=fi*o.infill/w;
    let t=Lo/run*moveT(run,sp(S.outer,w)*f1,S.aOuter)+Li/run*moveT(run,sp(S.inner,w)*f1,S.a)
      +Ls/chord*moveT(chord,sp(S.solid,w)*f1,S.a)+Lf/chord*moveT(chord,sp(S.fill,w)*f1,S.a);
    t=Math.max(t,Math.min(S.min,(Lw+Ls+Lf)/15));
    sec+=(t+S.layer)*rep;mat+=(wa+so+fi*o.infill)*h*rep;
  }
  const supMat=sup*.28+supA*1.2;
  sec+=supMat/(w*h)/sp(150,w)*1.25;
  // общая поправка на переезды, швы, юбку и продувку — по сверке со слайсером
  const all=(mat+supMat)*1.05;sec*=1.12;
  return {g:all/1000*o.dens,supG:supMat*1.05/1000*o.dens,sec,vol:vol/1000,open,layers:N,size:M.size,K:rep};
}
if(typeof module!=='undefined')module.exports={parseSTL,parseGcode,placeMesh,estimate,EST_SPEED,EST_MAT};
