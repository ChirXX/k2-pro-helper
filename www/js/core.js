/* Общие расчёты журнала и «Цены печати»: материалы, стоимость, узнавание одной и той же печати.
   Чистые функции без DOM — их проверяют tests/*.test.js. */
/* [название, плотность г/см³, мощность относительно PLA, разогрев кВт·ч].
   PLA ×1 — это «Принтер в среднем, Вт» из настроек (K2 Pro: 151 Вт по замеру igorslab.de).
   Остальное — оценка: у горячих пластиков стол 90–110 °C и греется камера; замеры Bambu дают для ABS и PC ×1,3–2,1. */
const J_MATS=[['PLA',1.24,1,.05],['PETG',1.27,1.15,.08],['ABS',1.04,1.7,.2],['ASA',1.07,1.7,.2],['TPU',1.21,.9,.04],['PC',1.20,1.7,.2],['PA (нейлон)',1.14,1.5,.15],['Другой',1.24,1,.05]];
const matOf=m=>J_MATS.find(x=>x[0]===m)||J_MATS[0];
const PRICE_DEF={kg:20,cur:'€',watt:150,kwh:0.25,hour:0,mark:0,kgm:{}};
function priceCfg(c){
  const p={...PRICE_DEF,...(c||{})};['kg','watt','kwh','hour','mark'].forEach(k=>p[k]=Math.max(0,+p[k]||0));
  p.cur=p.cur||'€';p.kgm=p.kgm||{};return p;
}
const kgPrice=(p,m)=>p.kgm[m]!=null&&p.kgm[m]!==''?+p.kgm[m]||0:p.kg;
/* Из чего складывается цена. x: {g — граммы, sec — время, mat, w — своя мощность (по ваттметру)}, p — priceCfg() */
function costOf(x,p){
  const [m,,k,warm]=matOf(x.mat),h=(+x.sec||0)/3600,own=x.w!=null&&x.w!=='';
  const watt=own?+x.w||0:p.watt*k,kwh=h>0?h*watt/1000+(own||!watt?0:warm):0;
  const plastic=(+x.g||0)/1000*kgPrice(p,x.mat||m),power=kwh*p.kwh,work=h*p.hour,self=plastic+power+work,mark=self*p.mark/100;
  return {plastic,kwh,power,work,self,mark,price:self+mark};
}

/* Одна и та же печать? A и B — записи с одного принтера об одном файле: {at — когда заметили конец, dur — сек, mm, act — когда последний раз видели её идущей}.
   Принтер держит «Готово» часами, поэтому время между записями само по себе ничего не доказывает. */
function samePrint(A,B){
  if(A.at>B.at)[A,B]=[B,A];
  const da=+A.dur||0,db=+B.dur||0;
  if(B.at-A.at<(db-30)*1000)return true;      // вторая не успела бы напечататься после первой
  if(B.act&&B.act>A.at)return false;          // видели, как она шла уже после конца первой
  return Math.abs(da-db)<=2&&(!A.mm||!B.mm||Math.abs(A.mm-B.mm)<=50); // те же секунды и тот же расход — это та же «Готово»
}
// материал по цели стола: точнее принтер не сообщает
const guessMat=bed=>bed>=90?'ABS':bed>=65?'PETG':'PLA';
if(typeof module!=='undefined')module.exports={J_MATS,priceCfg,costOf,samePrint,guessMat,kgPrice};
