// Núcleo de cálculo da Calculadora Elétrica de Campo (PS)
// Tabelas: NBR 5410:2004 (Tab. 36, 37, 38, 39, 40, 42, 45) e IEC 60228 (resistência). Conferir no texto oficial.
(function (G) {
"use strict";
const SEC = [1.5,2.5,4,6,10,16,25,35,50,70,95,120,150,185,240,300];
const p = s => s.trim().split(/\s+/).map(x => x.split("/").map(Number));
// [2 condutores carregados, 3 carregados] por seção 1,5..300 (alumínio: 16..300)
const IZ = {
 cu:{pvc:{
  A1:p("14.5/13.5 19.5/18 26/24 34/31 46/42 61/56 80/73 99/89 119/108 151/136 182/164 210/188 240/216 273/245 321/286 367/328"),
  A2:p("14/13 18.5/17.5 25/23 32/29 43/39 57/52 75/68 92/83 110/99 139/125 167/150 192/172 219/196 248/223 291/261 334/298"),
  B1:p("17.5/15.5 24/21 32/28 41/36 57/50 76/68 101/89 125/110 151/134 192/171 232/207 269/239 300/262 341/296 400/346 458/394"),
  B2:p("16.5/15 23/20 30/27 38/34 52/46 69/62 90/80 111/99 133/118 168/149 201/179 232/206 258/225 294/255 344/297 394/339"),
  C:p("19.5/17.5 27/24 36/32 46/41 63/57 85/76 112/96 138/119 168/144 213/184 258/223 299/259 344/299 392/341 461/403 530/464"),
  D:p("22/18 29/24 38/31 47/39 63/52 81/67 104/86 125/103 148/122 183/151 216/179 246/203 278/230 312/258 361/297 408/336"),
  E:p("22/18.5 30/25 40/34 51/43 70/60 94/80 119/101 148/126 180/153 232/196 282/238 328/276 379/319 434/364 514/430 593/497")},
 xlpe:{
  A1:p("19/17 26/23 35/31 45/40 61/54 81/73 106/95 131/117 158/141 200/179 241/216 278/249 318/285 362/324 424/380 486/435"),
  A2:p("18.5/16.5 25/22 33/30 42/38 57/51 76/68 99/89 121/109 145/130 183/164 220/197 253/227 290/259 329/295 386/346 442/396"),
  B1:p("23/20 31/28 42/37 54/48 75/66 100/88 133/117 164/144 198/175 253/222 306/269 354/312 393/342 449/384 528/450 603/514"),
  B2:p("22/19.5 30/26 40/35 51/44 69/60 91/80 119/105 146/128 175/154 221/194 265/233 305/268 334/300 384/340 459/398 532/455"),
  C:p("24/22 33/30 45/40 58/52 80/71 107/96 138/119 171/147 209/179 269/229 328/278 382/322 441/371 506/424 599/500 693/576"),
  D:p("26/22 34/29 44/37 56/46 73/61 95/79 121/101 146/122 173/144 213/178 252/211 287/240 324/271 363/304 419/351 474/396"),
  E:p("26/23 36/32 49/42 63/54 86/75 115/100 149/127 185/158 225/192 289/246 352/298 410/346 473/399 542/456 641/538 741/621")}},
 al:{pvc:{
  A1:p("48/43 63/57 77/70 93/84 118/107 142/129 164/149 189/170 215/194 252/227 289/261"),
  A2:p("44/41 58/53 71/65 86/78 108/98 130/118 150/135 172/155 195/176 229/207 263/237"),
  B1:p("60/53 79/70 97/86 118/104 150/133 181/161 210/186 234/204 266/230 312/269 358/306"),
  B2:p("54/48 71/62 86/77 104/92 131/116 157/139 181/160 201/176 230/199 269/232 308/265"),
  C:p("66/59 83/73 103/90 125/110 160/140 195/170 226/197 261/227 298/259 352/305 406/351"),
  D:p("62/52 80/66 96/80 113/94 140/117 166/138 189/157 213/178 240/200 277/230 313/260"),
  E:p("73/61 89/78 111/96 135/117 173/150 210/183 244/212 282/245 322/280 380/330 439/381")},
 xlpe:{
  A1:p("64/58 84/76 103/94 125/113 158/142 191/171 220/197 253/226 288/256 338/300 387/344"),
  A2:p("60/55 78/71 96/87 115/104 145/131 175/157 201/180 230/206 262/233 307/273 352/313"),
  B1:p("79/71 105/93 130/116 157/140 200/179 242/217 281/251 307/267 351/300 412/351 471/402"),
  B2:p("72/64 94/84 115/103 138/124 175/156 210/188 242/216 261/231 300/265 358/309 415/354"),
  C:p("84/76 101/90 126/112 154/136 198/174 241/211 280/245 324/283 371/323 439/382 508/440"),
  D:p("73/61 93/78 112/94 132/112 163/138 193/164 220/186 249/210 279/236 322/272 364/308"),
  E:p("91/77 108/97 135/120 164/146 211/187 257/227 300/263 346/304 397/347 470/409 543/471")}}};
// Resistência máx. a 20 °C (Ω/km), IEC 60228
const R20 = {
 cu5:[13.3,7.98,4.95,3.30,1.91,1.21,0.780,0.554,0.386,0.272,0.206,0.161,0.129,0.106,0.0801,0.0641],
 cu2:[12.1,7.41,4.61,3.08,1.83,1.15,0.727,0.524,0.387,0.268,0.193,0.153,0.124,0.0991,0.0754,0.0601],
 al2:[null,null,null,null,null,1.91,1.20,0.868,0.641,0.443,0.320,0.253,0.206,0.164,0.125,0.100],
 sol:[null,8.21,5.09,3.39,1.95,1.24,0.795,0.565,0.393,0.277,0.210,0.164,null,null,null,null]};
const ALFA = {cu:0.00393, al:0.00403};
const X_KM = 0.10; // reatância típica Ω/km (cabos juntos) – valor de referência
const METODOS = {
 A1:"A1 – condutores isolados em eletroduto embutido em parede isolante",
 A2:"A2 – cabo multipolar em eletroduto embutido em parede isolante",
 B1:"B1 – condutores isolados em eletroduto aparente ou embutido em alvenaria",
 B2:"B2 – cabo multipolar em eletroduto aparente ou embutido em alvenaria",
 C:"C – cabo uni/multipolar fixado direto na parede",
 D:"D – cabo em eletroduto enterrado",
 E:"E – cabo multipolar ao ar livre (ex.: multiplexado, bandeja perfurada)"};
const AGRUP = {
 feixe:[1,0.80,0.70,0.65,0.60,0.57,0.54,0.52,0.50,0.50,0.50,0.45,0.45,0.45,0.45,0.41,0.41,0.41,0.41,0.38],
 parede:[1,0.85,0.79,0.75,0.73,0.72,0.72,0.71,0.70],
 ar:[1,0.88,0.82,0.77,0.75,0.73,0.73,0.72,0.72],
 enterrado:[1,0.85,0.75,0.70,0.65,0.60]};
const linhaAgrup = m => m==="D"?"enterrado":m==="E"?"ar":m==="C"?"parede":"feixe";
function fAgrup(m, n){ const t = AGRUP[linhaAgrup(m)]; n = Math.max(1, Math.round(n||1)); return t[Math.min(n, t.length)-1]; }
function fTemp(isol, metodo, t){ const tmax = isol==="xlpe"?90:70, tref = metodo==="D"?20:30; if (t>=tmax) return 0; return Math.round(Math.sqrt((tmax-t)/(tmax-tref))*100)/100; }
const DISJ = [6,10,16,20,25,32,40,50,63,70,80,90,100,125,150,160,175,200,225,250,300,350,400,500,630,800,1000,1250,1600];
const proxDisj = I => DISJ.find(d => d >= I - 1e-9) || null;

// Sistemas de tensão (Rondônia). vfn/vff em volts.
const SIS = {
 mono127:{nome:"Monofásico 127 V (F+N)", tipo:"1", vfn:127, vff:null, faixa:[117,133]},
 mono220:{nome:"Monofásico 220 V (F+N, rede 380/220)", tipo:"1", vfn:220, vff:null, faixa:[202,231]},
 bi220:{nome:"Bifásico 220/127 V (2F+N)", tipo:"2", vfn:127, vff:220, faixa:[202,231]},
 mono240:{nome:"Monofásico rural 240/120 V (MRT)", tipo:"2", vfn:120, vff:240, faixa:[216,252]},
 mono440:{nome:"Monofásico rural 440/220 V (MRT particular)", tipo:"2", vfn:220, vff:440, faixa:[402,458]},
 tri220:{nome:"Trifásico 220/127 V", tipo:"3", vfn:127, vff:220, faixa:[202,231]},
 tri380:{nome:"Trifásico 380/220 V", tipo:"3", vfn:220, vff:380, faixa:[350,399]},
 tri440:{nome:"Trifásico 440/254 V (trafo particular)", tipo:"3", vfn:254, vff:440, faixa:[402,458]}};

// Ligação de uma carga num sistema: "3" (trifásica), "FF" (entre fases), "FN"
function ligacoes(sk){ const s=SIS[sk]; if (s.tipo==="1") return ["FN"]; if (s.tipo==="2") return ["FF","FN"]; return ["3","FF","FN"]; }
function tensaoLig(sk, lig){ const s=SIS[sk]; return lig==="3"||lig==="FF" ? s.vff : s.vfn; }
const kQueda = lig => lig==="3" ? Math.sqrt(3) : 2;
const carregados = lig => lig==="3" ? 3 : 2;
function corrente(P_W, sk, lig, fp){ const V=tensaoLig(sk,lig); return lig==="3" ? P_W/(Math.sqrt(3)*V*fp) : P_W/(V*fp); }

function rOhmKm(i, mat, flex, tC){ const tab = mat==="al" ? R20.al2 : mat==="sol" ? R20.sol : (flex ? R20.cu5 : R20.cu2); const r=tab[i]; if (r==null) return null; const a = mat==="al"?ALFA.al:ALFA.cu; return r*(1+a*(tC-20)); }
// queda (V) num trecho; L em metros; cosφ; sinal -1 em X para injeção com fp unitário não importa
function quedaV(k, I, Lm, R, cos){ const sin=Math.sqrt(Math.max(0,1-cos*cos)); return k*I*(Lm/1000)*(R*cos + X_KM*sin); }

// Dimensiona um circuito CA. o = {Ib, sk, lig, mat, isol, metodo, flex, L, cos, tAmb, nCirc, lim, sMin, fProt, In}
function dimensiona(o){
 const lig=o.lig, V=tensaoLig(o.sk,lig), k=kQueda(lig), nc=carregados(lig);
 const tab = IZ[o.mat][o.isol][o.metodo];
 const off = o.mat==="al" ? 5 : 0;
 const ft = fTemp(o.isol,o.metodo,o.tAmb), fa = fAgrup(o.metodo,o.nCirc), f=ft*fa;
 const In = o.In || proxDisj(o.Ib*(o.fProt||1));
 const tC = o.tCond || (o.isol==="xlpe"?90:70);
 const sMin = Math.max(o.sMin||0, o.mat==="al"?16:0);
 const linhas=[]; let iCap=-1, iDv=-1, iMin=-1;
 for (let i=off;i<SEC.length;i++){
  const Iz = tab[i-off][nc===3?1:0]*f; const R=rOhmKm(i,o.mat,o.flex,tC);
  const dv = quedaV(k,o.Ib,o.L,R,o.cos), pct = dv/V*100;
  linhas.push({s:SEC[i], Iz, dv, pct, R});
  if (iCap<0 && In && Iz>=In-1e-9) iCap=i; if (iDv<0 && pct<=o.lim+1e-9) iDv=i; if (iMin<0 && SEC[i]>=sMin) iMin=i;
 }
 const ok = iCap>=0 && iDv>=0;
 const iSel = ok ? Math.max(iCap,iDv,iMin) : -1;
 const sel = iSel>=0 ? linhas[iSel-off] : null;
 return {V,k,nc,ft,fa,f,In,tC,linhas,ok, sCap: iCap>=0?SEC[iCap]:null, sDv: iDv>=0?SEC[iDv]:null, sMin, sel};
}

// Motores: rendimento e FP típicos (trifásico IV polos, referência de catálogo) – conferir placa
const MOT3 = [[0.5,.72,.70],[0.75,.77,.72],[1,.80,.75],[1.5,.83,.78],[2,.84,.80],[3,.86,.80],[4,.87,.81],[5,.88,.82],[6,.88,.82],[7.5,.89,.83],[10,.90,.84],[12.5,.905,.84],[15,.91,.84],[20,.915,.85],[25,.92,.85],[30,.925,.85],[40,.93,.86],[50,.935,.86],[60,.94,.86],[75,.94,.86],[100,.945,.87],[125,.95,.87],[150,.95,.87]];
function motorTipico(cv, tri){ if (!tri){ const eta = cv<=1?.68:cv<=3?.74:.78; return {eta, fp:.80}; } let r=MOT3[0]; for (const m of MOT3) if (cv>=m[0]-1e-9) r=m; return {eta:r[1], fp:r[2]}; }
const CV_W = 735.5;

// Energisa (NDU-001 v6.3, 2025) – limites por tipo de ligação. CONFERIR versão vigente.
const ENERGISA = {M127:8.8, M220:15.4, B:17.7, R230:23, T:69, cargaBT:75, motMonoM:2, motMonoB:5, motMonoR:7.5, motTriTotal:30, motMax:30, partidaTri:5};
const TRAFO3 = [15,30,45,75,112.5,150,225,300,500,750,1000];
const TRAFO1 = [5,10,15,25,37.5,50,75,100];
const PARTIDA = {direta:7, yd:7/3, soft:3, inversor:1.5};

// Solar – cabo CC (EN 50618, tab. A.3, ambiente até 60 °C) [2,5..120]
const IZSOL = {livre:[41,55,70,98,132,176,218,276,347,416,488], superficie:[39,52,67,93,125,167,207,262,330,395,464], juntos:[33,44,57,79,105,142,176,222,280,336,394]};
const SECSOL = [2.5,4,6,10,16,25,35,50,70,95,120];
function fTempSol(t){ if (t<=60) return 1; if (t<=70) return .91; if (t<=80) return .82; if (t<=90) return .71; return .58; }
function dimensionaCC(o){ // o={Isc, Imp, Vmp, np, L, inst, tAmb, nCirc, lim, tCond, sMin}
 const Ib = 1.25*o.Isc*o.np, Iop=o.Imp*o.np; const linhas=[]; let iCap=-1,iDv=-1;
 for (let j=0;j<SECSOL.length;j++){
  const i = SEC.indexOf(SECSOL[j]); let Iz;
  if (o.inst==="eletroduto"){ Iz = IZ.cu.xlpe.B1[i][0]*fTemp("xlpe","B1",Math.min(o.tAmb,85))*fAgrup("B1",o.nCirc); }
  else Iz = IZSOL[o.inst][j]*fTempSol(o.tAmb)*(o.inst==="juntos"?1:fAgrup("E",o.nCirc));
  const R=rOhmKm(i,"sol",true,o.tCond); const dv=2*Iop*(o.L/1000)*R; const pct=dv/o.Vmp*100; const perda=2*Iop*Iop*(o.L/1000)*R;
  linhas.push({s:SECSOL[j],Iz,dv,pct,perda,R});
  if (iCap<0 && Iz>=Ib) iCap=j; if (iDv<0 && pct<=o.lim+1e-9) iDv=j;
 }
 let iMin=SECSOL.findIndex(x=>x>=(o.sMin||0)); if(iMin<0) iMin=0;
 const ok=iCap>=0&&iDv>=0, iSel=ok?Math.max(iCap,iDv,iMin):-1;
 return {Ib,Iop,linhas,ok,sCap:iCap>=0?SECSOL[iCap]:null,sDv:iDv>=0?SECSOL[iDv]:null,sel:iSel>=0?linhas[iSel]:null};
}
// Elevação/queda no trafo (aprox.): ΔV% ≈ (S/Sn)·(R%·cosφ + X%·senφ)
function quedaTrafo(S_kVA, Sn, Zpct, XR, cos, injecao){ const Rp=Zpct/Math.sqrt(1+XR*XR), Xp=Rp*XR, sin=Math.sqrt(Math.max(0,1-cos*cos)); const s=S_kVA/Sn; return injecao ? s*(Rp*cos - Xp*sin) : s*(Rp*cos + Xp*sin); }

const API = {SEC,IZ,R20,METODOS,AGRUP,fAgrup,fTemp,DISJ,proxDisj,SIS,ligacoes,tensaoLig,kQueda,carregados,corrente,rOhmKm,quedaV,dimensiona,motorTipico,CV_W,ENERGISA,TRAFO3,TRAFO1,PARTIDA,IZSOL,SECSOL,dimensionaCC,quedaTrafo,X_KM};
if (typeof module!=="undefined") module.exports=API; else G.CALC=API;
})(this);
