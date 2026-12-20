// Núcleo de cálculo da Calculadora de Baterias PS (grid zero, retrofit híbrido e off-grid)
// Dados de equipamentos: datasheets e manuais da PHB Solar lidos em 20/dez/2026 (fonte em cada item).
// Campos null = não constam no datasheet: a tela marca "a conferir".
(function (G) {
"use strict";

// ---------------------------------------------------------------- REDES
const REDES = {
 m127:{nome:"Monofásica 127 V (fase-neutro)", v:127, fases:1},
 m220:{nome:"Monofásica 220 V", v:220, fases:1},
 b220:{nome:"Bifásica 220/127 V", v:220, fases:2},
 b240:{nome:"Monofásica rural 240/120 V (MRT)", v:240, fases:2},
 t220:{nome:"Trifásica 220/127 V", v:220, fases:3},
 t380:{nome:"Trifásica 380/220 V", v:380, fases:3}};

// ---------------------------------------------------------------- BATERIAS PHB
const F = {
 lynx54:"Página do produto PHB LynX 5.4 (energiasolarphb.com.br/produto/bateria-de-litio-phb-lynx-5-4/). O datasheet em PDF não abriu.",
 lynxa:"Datasheet PHB Lynx A G3 LX A5.0-30 (plataformaphbsolar.com.br/imagemsite/baterias/datasheet/datasheet_lynxa_g3.pdf)",
 lynxu:"Datasheet PHB Lynx U G3 LX U5.0-30 (plataformaphbsolar.com.br/imagemsite/baterias/datasheet/datasheet_lynxu_g3.pdf)",
 bats:"Datasheet BAT S High Voltage, módulo GW5.1-PACK-I-G10 (plataformaphbsolar.com.br/imagemsite/bateria/datasheet/datasheet_datasheet.pdf)",
 es:"Datasheet PHB linha ES (plataformaphbsolar.com.br/imagemsite/inversor/datasheet/datasheet_linha_es.pdf)",
 esd:"Manual do usuário PHB linha ES v2.1 (modelos 3648D-ES e 5048D-ES)",
 esld:"Datasheet e manual PHB linha ESLD (datasheet_linha_esld.pdf e manual_do_usuario_7k5_10k_esld.pdf)",
 etl:"Datasheet e manual PHB linha ETL (datasheet_linha_etl.pdf e manual_do_usuario_linha_etl.pdf)",
 et:"Datasheet e manual PHB linha ET (datasheet_datasheet_phb_et.pdf e linha_et.pdf)",
 mks:"Manual PHB linha MKS (plataformaphbsolar.com.br/imagemsite/hibrido_offgrid/manual/linha_mks.pdf)",
 vm:"Página do produto PHB3048-VM. O datasheet em PDF não abriu."};

// compat: linha do inversor -> "ok" (consta no manual) | "conferir"
const BAT = [
 {id:"lynxu", nome:"PHB Lynx U G3 (LX U5.0-30)", hv:false, vNom:51.2, vMin:43.2, vMax:58.24, eNom:5.12, eUtil:5.0, ah:100,
  iChNom:60, iChMax:90, iDisNom:100, iDisMax:100, iPico:200, tPico:30, pCont:4950, ciclos:6000, eff:0.96, parMax:30,
  ip:"IP65 (pode ficar em área externa)", peso:50, tCarga:"0 a 55 °C", garantia:null, cabo:25,
  compat:{ETL:"ok", ESLD:"ok", ES:"conferir", "ES-D":"conferir", MKS:"conferir", VM:"conferir"}, fonte:F.lynxu},
 {id:"lynxa", nome:"PHB Lynx A G3 (LX A5.0-30)", hv:false, vNom:51.2, vMin:43.2, vMax:58.24, eNom:5.12, eUtil:5.0, ah:100,
  iChNom:60, iChMax:90, iDisNom:100, iDisMax:150, iPico:200, tPico:30, pCont:7200, ciclos:6000, eff:0.96, parMax:30,
  ip:"IP20 (só em local abrigado)", peso:44, tCarga:"0 a 55 °C", garantia:null, cabo:50,
  compat:{ETL:"ok", ESLD:"ok", ES:"conferir", "ES-D":"conferir", MKS:"conferir", VM:"conferir"}, fonte:F.lynxa},
 {id:"lynx54", nome:"PHB LynX 5.4", hv:false, vNom:51.2, vMin:null, vMax:null, eNom:5.4, eUtil:4.86, ah:null,
  iChNom:null, iChMax:null, iDisNom:null, iDisMax:null, iPico:null, tPico:null, pCont:null, ciclos:null, eff:null, parMax:6,
  ip:"IP65", peso:57, tCarga:null, garantia:"5 anos BMS e 10 anos células", cabo:null,
  compat:{ES:"conferir", "ES-D":"conferir", MKS:"conferir", VM:"conferir"}, fonte:F.lynx54},
 {id:"bats", nome:"PHB BAT S High Voltage (módulo 5,12 kWh)", hv:true, vNom:51.2, vMin:45.92, vMax:57.76, eNom:5.12, eUtil:5.0, ah:100,
  modMin:3, modMax:11, torresMax:6, iChMax:100, iDisMax:110, ciclos:6000, eff:0.96,
  ip:"IP20 (só em local abrigado)", peso:42.5, tCarga:"0 a 55 °C", garantia:null,
  nota380:"O datasheet diz que as torres de 3 e 4 módulos não servem nos inversores de 380 V (15 a 30 kW).",
  compat:{ET:"conferir"}, fonte:F.bats}];

// ---------------------------------------------------------------- INVERSORES PHB
// pNom W (rede) | sBk VA backup | sPico VA por tPico s | iBat A (carga/descarga) | mppt: [{i:A máx, isc:A, str:nº strings}]
// acopla: acoplamento CA de inversor on-grid existente | zero: limitação de injeção (grid zero)
const INV = [
 {id:"PHB3548-ES", linha:"ES", disjMin:125, tipo:"hibrido", redes:["m127"], pNom:3500, sBk:3500, sPico:6000, tPico:10, hv:false, iCh:75, iDis:75, pBat:null,
  mppt:[{i:16,isc:23,str:2},{i:16,isc:23,str:2}], vdcMax:600, mpptMin:60, mpptMax:550, pvMax:null, effBk:0.94, paralelo:0,
  acopla:"conferir", zero:"conferir", disj:"Disjuntor CC externo ≥ 125 A se a bateria não tiver disjuntor (manual ES)", caboMin:null, fonte:F.es},
 {id:"PHB3648-ES", linha:"ES", disjMin:125, tipo:"hibrido", redes:["m220","b220"], pNom:3600, sBk:3600, sPico:null, tPico:null, hv:false, iCh:75, iDis:75, pBat:null,
  mppt:[{i:16,isc:23,str:2},{i:16,isc:23,str:2}], vdcMax:600, mpptMin:60, mpptMax:550, pvMax:null, effBk:0.94, paralelo:0,
  acopla:"conferir", zero:"conferir", disj:"Disjuntor CC externo ≥ 125 A (manual ES)", caboMin:null,
  fonte:"Matéria Canal Solar (fev/2024) + manual ES. Pico e corrente de bateria não confirmados para este modelo."},
 {id:"PHB5048-ES", linha:"ES", disjMin:125, tipo:"hibrido", redes:["m220","b220"], pNom:5000, sBk:5000, sPico:10000, tPico:10, hv:false, iCh:100, iDis:100, pBat:null,
  mppt:[{i:16,isc:23,str:2},{i:16,isc:23,str:2}], vdcMax:600, mpptMin:60, mpptMax:550, pvMax:null, effBk:0.955, paralelo:0,
  acopla:"conferir", zero:"conferir", disj:"Disjuntor CC externo ≥ 125 A (manual ES)", caboMin:null, fonte:F.es},
 {id:"PHB6048-ES", linha:"ES", disjMin:125, tipo:"hibrido", redes:["m220","b220"], pNom:6000, sBk:6000, sPico:10000, tPico:10, hv:false, iCh:120, iDis:120, pBat:null,
  mppt:[{i:16,isc:23,str:2},{i:16,isc:23,str:2}], vdcMax:600, mpptMin:60, mpptMax:550, pvMax:null, effBk:0.957, paralelo:0,
  acopla:"conferir", zero:"conferir", disj:"Disjuntor CC externo ≥ 125 A (manual ES)", caboMin:null, fonte:F.es+" Não aparece mais na lista do site (dez/2026)."},
 {id:"PHB3648D-ES", linha:"ES-D", disjMin:125, tipo:"hibrido", redes:["m220","b220"], pNom:3600, sBk:3680, sPico:5520, tPico:10, hv:false, iCh:75, iDis:75, pBat:null,
  mppt:[{i:11,isc:null,str:2},{i:11,isc:null,str:2}], vdcMax:580, mpptMin:125, mpptMax:550, pvMax:null, effBk:0.94, paralelo:0,
  acopla:"conferir", zero:"conferir", disj:"Disjuntor CC externo ≥ 125 A; bateria ≥ 50 Ah (≥ 100 Ah com saída para a rede)", caboMin:null, fonte:F.esd},
 {id:"PHB5048D-ES", linha:"ES-D", disjMin:125, tipo:"hibrido", redes:["m220","b220"], pNom:5000, sBk:4600, sPico:6900, tPico:10, hv:false, iCh:100, iDis:100, pBat:null,
  mppt:[{i:11,isc:null,str:2},{i:11,isc:null,str:2}], vdcMax:580, mpptMin:125, mpptMax:550, pvMax:null, effBk:0.94, paralelo:0,
  acopla:"conferir", zero:"conferir", disj:"Disjuntor CC externo ≥ 125 A; bateria ≥ 50 Ah (≥ 100 Ah com saída para a rede)", caboMin:null, fonte:F.esd},
 {id:"PHB7K5-ESLD", linha:"ESLD", disjMin:165, tipo:"hibrido", redes:["b220","b240","m220"], pNom:7500, sBk:7500, sPico:15000, tPico:10, hv:false, iCh:165, iDis:165, pBat:null,
  mppt:[{i:40,isc:52,str:3},{i:20,isc:26,str:2}], vdcMax:600, mpptMin:50, mpptMax:550, pvMax:null, effBk:0.955, paralelo:10,
  acopla:true, zero:true, vocMicro:490, disj:"Disjuntor de bateria ≥ 165 A e ≥ 60 Vcc (manual ESLD)", caboMin:70, fonte:F.esld},
 {id:"PHB10K-ESLD", linha:"ESLD", disjMin:220, tipo:"hibrido", redes:["b220","b240","m220"], pNom:10000, sBk:10000, sPico:20000, tPico:10, hv:false, iCh:220, iDis:220, pBat:null,
  mppt:[{i:40,isc:52,str:4},{i:40,isc:52,str:2}], vdcMax:600, mpptMin:50, mpptMax:550, pvMax:null, effBk:0.955, paralelo:10,
  acopla:true, zero:true, vocMicro:490, disj:"Disjuntor de bateria ≥ 220 A e ≥ 60 Vcc (manual ESLD)", caboMin:70, fonte:F.esld},
 {id:"PHB12K-ETL", linha:"ETL", tipo:"hibrido", redes:["t220"], pNom:12000, sBk:12000, sPico:24000, tPico:10, hv:false, iCh:250, iDis:250, pBat:12000, pBatDis:13200,
  mppt:[{i:20,isc:26,str:1},{i:20,isc:26,str:1},{i:20,isc:26,str:1}], vdcMax:1000, mpptMin:150, mpptMax:850, pvMax:null, effBk:0.955, paralelo:10,
  acopla:true, zero:true, disj:"Disjuntor CC conforme o manual ETL; cabos de bateria e comunicação com menos de 3 m", caboMin:null, fonte:F.etl},
 {id:"PHB20K-ETL", linha:"ETL", tipo:"hibrido", redes:["t380"], pNom:20000, sBk:20000, sPico:40000, tPico:10, hv:false, iCh:208, iDis:208, pBat:20000, pBatDis:22000,
  mppt:[{i:20,isc:26,str:1},{i:20,isc:26,str:1},{i:20,isc:26,str:1},{i:20,isc:26,str:1}], vdcMax:1000, mpptMin:150, mpptMax:850, pvMax:null, effBk:0.955, paralelo:10,
  acopla:true, zero:true, disj:"Disjuntor CC conforme o manual ETL; cabos de bateria e comunicação com menos de 3 m", caboMin:null, fonte:F.etl},
 {id:"PHB12K-ET", linha:"ET", disjMin:63, tipo:"hibrido", redes:["t220"], pNom:12000, sBk:12000, sPico:14400, tPico:60, hv:true, batV:[112,650], batIn:1, iCh:50, iDis:50, pBat:12000,
  mppt:[{i:30,isc:38,str:2},{i:30,isc:38,str:2}], vdcMax:800, mpptMin:200, mpptMax:650, pvMax:null, effBk:0.975, paralelo:0,
  acopla:"conferir", zero:"conferir", disj:"Disjuntor CC ≥ 63 A e ≥ 1000 Vcc, 2 polos, mais chave CC entre inversor e bateria (manual ET)", caboMin:null, fonte:F.et},
 {id:"PHB18K-ET", linha:"ET", disjMin:63, tipo:"hibrido", redes:["t220"], pNom:18000, sBk:18000, sPico:21600, tPico:60, hv:true, batV:[112,650], batIn:2, iCh:50, iDis:50, pBat:18000,
  mppt:[{i:30,isc:38,str:2},{i:30,isc:38,str:2},{i:30,isc:38,str:2}], vdcMax:800, mpptMin:200, mpptMax:650, pvMax:null, effBk:0.975, paralelo:0,
  acopla:"conferir", zero:"conferir", disj:"Disjuntor CC ≥ 63 A e ≥ 1000 Vcc por entrada, 2 polos (manual ET)", caboMin:null, fonte:F.et},
 {id:"PHB20K-ET", linha:"ET", disjMin:63, tipo:"hibrido", redes:["t380"], pNom:20000, sBk:20000, sPico:24000, tPico:60, hv:true, batV:[200,800], batIn:1, iCh:50, iDis:50, pBat:20000, v380:true,
  mppt:[{i:30,isc:38,str:2},{i:30,isc:38,str:2}], vdcMax:1000, mpptMin:200, mpptMax:850, pvMax:30000, effBk:0.975, paralelo:0,
  acopla:"conferir", zero:"conferir", disj:"Disjuntor CC ≥ 63 A e ≥ 1000 Vcc, 2 polos (manual ET)", caboMin:null, fonte:F.et},
 {id:"PHB30K-ET", linha:"ET", disjMin:63, tipo:"hibrido", redes:["t380"], pNom:30000, sBk:30000, sPico:36000, tPico:60, hv:true, batV:[200,800], batIn:2, iCh:50, iDis:50, pBat:30000, v380:true,
  mppt:[{i:30,isc:38,str:2},{i:30,isc:38,str:2},{i:30,isc:38,str:2}], vdcMax:1000, mpptMin:200, mpptMax:850, pvMax:45000, effBk:0.975, paralelo:0,
  acopla:"conferir", zero:"conferir", disj:"Disjuntor CC ≥ 63 A e ≥ 1000 Vcc por entrada, 2 polos (manual ET)", caboMin:null, fonte:F.et},
 {id:"PHB3048-MKS", linha:"MKS", tipo:"offgrid", redes:["m127"], pNom:3000, sBk:3000, sPico:6000, tPico:5, hv:false, iCh:60, iDis:null, pBat:null, iChCA:40,
  mppt:[{i:18,isc:null,str:1}], vdcMax:500, mpptMin:120, mpptMax:430, pvMax:5000, effBk:0.90, paralelo:9,
  acopla:false, zero:false, disj:"Fusível/disjuntor CC conforme o manual MKS", caboMin:null, fonte:F.mks},
 {id:"PHB5048-MKS", linha:"MKS", tipo:"offgrid", redes:["m220"], pNom:5000, sBk:5000, sPico:10000, tPico:5, hv:false, iCh:100, iDis:null, pBat:null, iChCA:100,
  mppt:[{i:18,isc:null,str:1}], vdcMax:500, mpptMin:120, mpptMax:430, pvMax:5000, effBk:0.90, paralelo:9,
  acopla:false, zero:false, disj:"Fusível/disjuntor CC conforme o manual MKS", caboMin:null, fonte:F.mks},
 {id:"PHB3048-VM", linha:"VM", tipo:"offgrid", redes:["m220"], pNom:3000, sBk:3000, sPico:null, tPico:null, hv:false, iCh:null, iDis:null, pBat:null,
  mppt:[{i:null,isc:null,str:1}], vdcMax:null, mpptMin:null, mpptMax:null, pvMax:null, effBk:null, paralelo:0,
  acopla:false, zero:false, disj:"Conferir no manual VM", caboMin:null, fonte:F.vm}];

// ---------------------------------------------------------------- PLACAS (site da PHB, 20/dez/2026)
// coefOk=false: a página não traz os coeficientes; usa -0,30 %/°C (Voc) e -0,35 %/°C (Pmax), valores conservadores
const MOD = [{"id": "ronma620", "nome": "Ronma 620 W bifacial (frame composite)", "grupo": "atual", "pmax": 620, "voc": 49.6, "vmp": 41.4, "isc": 15.91, "imp": 14.99, "bVoc": -0.3, "gPmax": -0.35, "coefOk": false, "fonte": "Página do produto no site da PHB (energiasolarphb.com.br/modulos)"}, {"id": "ronma585", "nome": "Ronma 585 W bifacial (frame composite)", "grupo": "atual", "pmax": 585, "voc": 53.26, "vmp": 45.06, "isc": 13.83, "imp": 13.0, "bVoc": -0.3, "gPmax": -0.35, "coefOk": false, "fonte": "Página do produto no site da PHB (energiasolarphb.com.br/modulos)"}, {"id": "ja605", "nome": "JA Solar JAM66D45-605/LB", "grupo": "atual", "pmax": 605.0, "voc": 47.9, "vmp": 39.6, "isc": 16.0, "imp": 15.28, "bVoc": -0.247, "gPmax": -0.317, "coefOk": true, "fonte": "Base CEC/NREL (SAM 2026.7.3), modelo listado no site da PHB"}, {"id": "ja625", "nome": "JA Solar JAM66D45-625/LB", "grupo": "atual", "pmax": 625, "voc": 48.7, "vmp": 40.45, "isc": 16.15, "imp": 15.45, "bVoc": -0.247, "gPmax": -0.317, "coefOk": true, "fonte": "Página do produto no site da PHB (energiasolarphb.com.br/modulos); coeficientes da base CEC/NREL"}, {"id": "ja635", "nome": "JA Solar JAM66D45-635/LB", "grupo": "atual", "pmax": 635.0, "voc": 49.1, "vmp": 40.94, "isc": 16.21, "imp": 15.51, "bVoc": -0.247, "gPmax": -0.317, "coefOk": true, "fonte": "Base CEC/NREL (SAM 2026.7.3), modelo listado no site da PHB (consta na tabela de módulos da PHB)"}, {"id": "dm610g", "nome": "DMEGC DM610G12RT-B66HSW", "grupo": "atual", "pmax": 610.0, "voc": 48.7, "vmp": 40.5, "isc": 15.99, "imp": 15.09, "bVoc": -0.234, "gPmax": -0.299, "coefOk": true, "fonte": "Base CEC/NREL (SAM 2026.7.3), modelo listado no site da PHB"}, {"id": "dm620g", "nome": "DMEGC DM620G12RT-B66HSW", "grupo": "atual", "pmax": 620, "voc": 48.69, "vmp": 40.85, "isc": 16.11, "imp": 15.2, "bVoc": -0.234, "gPmax": -0.299, "coefOk": true, "fonte": "Página do produto no site da PHB (energiasolarphb.com.br/modulos); coeficientes da mesma linha DMEGC G12RT na base CEC/NREL"}, {"id": "dm625g", "nome": "DMEGC DM625G12RT-B66HSW", "grupo": "atual", "pmax": 625, "voc": 49.29, "vmp": 41.05, "isc": 16.17, "imp": 15.25, "bVoc": -0.234, "gPmax": -0.299, "coefOk": true, "fonte": "Página do produto no site da PHB (energiasolarphb.com.br/modulos); coeficientes da base CEC/NREL"}, {"id": "dm630g", "nome": "DMEGC DM630G12RT-B66HSW", "grupo": "atual", "pmax": 630.0, "voc": 49.5, "vmp": 41.3, "isc": 16.23, "imp": 15.3, "bVoc": -0.234, "gPmax": -0.299, "coefOk": true, "fonte": "Base CEC/NREL (SAM 2026.7.3), modelo listado no site da PHB (a página da PHB não abriu)"}, {"id": "jk630", "nome": "Jinko 630 W bifacial (JKM630N-66HL4M-BDV)", "grupo": "atual", "pmax": 630, "voc": 49.48, "vmp": 41.02, "isc": 16.2, "imp": 15.36, "bVoc": -0.257, "gPmax": -0.299, "coefOk": true, "fonte": "Página do produto no site da PHB (energiasolarphb.com.br/modulos); coeficientes da base CEC/NREL (mesmos valores elétricos)"}, {"id": "jk635", "nome": "Jinko 635 W bifacial (JKM635N-66HL4M-BDV)", "grupo": "atual", "pmax": 635, "voc": 49.68, "vmp": 41.16, "isc": 16.26, "imp": 15.43, "bVoc": -0.257, "gPmax": -0.299, "coefOk": true, "fonte": "Página do produto no site da PHB (energiasolarphb.com.br/modulos); coeficientes da base CEC/NREL (mesmos valores elétricos)"}, {"id": "jk650", "nome": "Jinko 650 W bifacial (Tiger Neo III)", "grupo": "atual", "pmax": 650, "voc": 50.6, "vmp": 41.92, "isc": 16.34, "imp": 15.61, "bVoc": -0.3, "gPmax": -0.35, "coefOk": false, "fonte": "Página do produto no site da PHB (energiasolarphb.com.br/modulos)"}, {"id": "st625", "nome": "Suntech 625 W bifacial (STP625S-H66-Nsh+)", "grupo": "atual", "pmax": 625, "voc": 49.3, "vmp": 40.98, "isc": 16.13, "imp": 15.25, "bVoc": -0.25, "gPmax": -0.29, "coefOk": true, "fonte": "Página do produto no site da PHB (energiasolarphb.com.br/modulos); coeficientes do datasheet Suntech STP615-635S-H66-Nsh+"}, {"id": "ht630", "nome": "Haitai 630 W bifacial", "grupo": "atual", "pmax": 630, "voc": 48.67, "vmp": 41.22, "isc": 16.18, "imp": 15.29, "bVoc": -0.3, "gPmax": -0.35, "coefOk": false, "fonte": "Página do produto no site da PHB (energiasolarphb.com.br/modulos)"}, {"id": "byd610", "nome": "BYD 610 W (Finame)", "grupo": "atual", "pmax": 610, "voc": 48.69, "vmp": 41.45, "isc": null, "imp": 14.97, "bVoc": -0.3, "gPmax": -0.35, "coefOk": false, "fonte": "Página do produto no site da PHB (energiasolarphb.com.br/modulos)", "nota": "A página não traz a Isc"}, {"id": "byd605", "nome": "BYD 605 W (Finame)", "grupo": "atual", "pmax": 605, "voc": 48.49, "vmp": 41.25, "isc": null, "imp": 14.91, "bVoc": -0.3, "gPmax": -0.35, "coefOk": false, "fonte": "Página do produto no site da PHB (energiasolarphb.com.br/modulos)", "nota": "A página não traz a Isc"}, {"id": "ast575", "nome": "Astronergy CHSM72N(DG)/F-HC-575", "grupo": "atual", "pmax": 575, "voc": 52.15, "vmp": 43.82, "isc": 13.89, "imp": 13.12, "bVoc": -0.3, "gPmax": -0.35, "coefOk": false, "fonte": "Página do produto no site da PHB (energiasolarphb.com.br/modulos)"}, {"id": "jn590", "nome": "Jinergy JNBN144-590", "grupo": "atual", "pmax": 590, "voc": 51.63, "vmp": 43.32, "isc": 14.24, "imp": 13.62, "bVoc": -0.3, "gPmax": -0.35, "coefOk": false, "fonte": "Página do produto no site da PHB (energiasolarphb.com.br/modulos)"}, {"id": "dm605m", "nome": "DMEGC DM605M10RT-B72HST", "grupo": "atual", "pmax": 605, "voc": 53.78, "vmp": 40.5, "isc": 14.18, "imp": 13.6, "bVoc": -0.3, "gPmax": -0.35, "coefOk": false, "fonte": "Página do produto no site da PHB (energiasolarphb.com.br/modulos)", "nota": "A Vmp da página (40,50 V) parece baixa para Voc de 53,78 V: confira no datasheet"}, {"id": "dm610m", "nome": "DMEGC DM610M10RT-B72HSW", "grupo": "atual", "pmax": 610, "voc": 53.97, "vmp": 45.49, "isc": 14.32, "imp": 13.42, "bVoc": -0.3, "gPmax": -0.35, "coefOk": false, "fonte": "Página do produto no site da PHB (energiasolarphb.com.br/modulos)"}, {"id": "dm585", "nome": "DMEGC DM585M10T-B72HSW/HBW", "grupo": "antiga", "pmax": 585.0, "voc": 52.7, "vmp": 44.0, "isc": 14.05, "imp": 13.3, "bVoc": -0.238, "gPmax": -0.298, "coefOk": true, "fonte": "Base CEC/NREL (SAM 2026.7.3), modelo listado no site da PHB"}, {"id": "dm590", "nome": "DMEGC DM590M10T-B72HSW", "grupo": "antiga", "pmax": 590.0, "voc": 52.9, "vmp": 44.2, "isc": 14.11, "imp": 13.36, "bVoc": -0.238, "gPmax": -0.298, "coefOk": true, "fonte": "Base CEC/NREL (SAM 2026.7.3), modelo listado no site da PHB"}, {"id": "ja550", "nome": "JA Solar JAM72S30-550/MR", "grupo": "antiga", "pmax": 550.0, "voc": 49.9, "vmp": 41.96, "isc": 14.0, "imp": 13.11, "bVoc": -0.262, "gPmax": -0.33, "coefOk": true, "fonte": "Base CEC/NREL (SAM 2026.7.3), modelo listado no site da PHB"}, {"id": "lg555", "nome": "Longi LR5-72HPH-555M", "grupo": "antiga", "pmax": 555.0, "voc": 49.95, "vmp": 42.1, "isc": 14.04, "imp": 13.19, "bVoc": -0.282, "gPmax": -0.375, "coefOk": true, "fonte": "Base CEC/NREL (SAM 2026.7.3), modelo listado no site da PHB"}, {"id": "lg550", "nome": "Longi LR5-72HPH-550M", "grupo": "antiga", "pmax": 550.0, "voc": 49.8, "vmp": 41.95, "isc": 13.983, "imp": 13.12, "bVoc": -0.282, "gPmax": -0.375, "coefOk": true, "fonte": "Base CEC/NREL (SAM 2026.7.3), modelo listado no site da PHB"}, {"id": "lg545", "nome": "Longi LR5-72HPH-545M", "grupo": "antiga", "pmax": 545.0, "voc": 49.65, "vmp": 41.8, "isc": 13.915, "imp": 13.038, "bVoc": -0.282, "gPmax": -0.375, "coefOk": true, "fonte": "Base CEC/NREL (SAM 2026.7.3), modelo listado no site da PHB"}, {"id": "ja545", "nome": "JA Solar JAM72D30-545/MB", "grupo": "antiga", "pmax": 545.0, "voc": 49.75, "vmp": 41.8, "isc": 13.93, "imp": 13.04, "bVoc": -0.261, "gPmax": -0.33, "coefOk": true, "fonte": "Base CEC/NREL (SAM 2026.7.3), modelo listado no site da PHB"}, {"id": "ja540", "nome": "JA Solar JAM72D30-540/MB", "grupo": "antiga", "pmax": 540.0, "voc": 49.6, "vmp": 41.64, "isc": 13.86, "imp": 12.97, "bVoc": -0.261, "gPmax": -0.33, "coefOk": true, "fonte": "Base CEC/NREL (SAM 2026.7.3), modelo listado no site da PHB"}, {"id": "jk540", "nome": "Jinko JKM540M-72HL4-V", "grupo": "antiga", "pmax": 540.0, "voc": 49.42, "vmp": 40.7, "isc": 13.85, "imp": 13.27, "bVoc": -0.295, "gPmax": -0.342, "coefOk": true, "fonte": "Base CEC/NREL (SAM 2026.7.3), modelo listado no site da PHB"}, {"id": "lg540", "nome": "Longi LR5-72HBD-540M", "grupo": "antiga", "pmax": 540.0, "voc": 49.5, "vmp": 41.65, "isc": 13.85, "imp": 12.97, "bVoc": -0.266, "gPmax": -0.354, "coefOk": true, "fonte": "Base CEC/NREL (SAM 2026.7.3), modelo listado no site da PHB"}, {"id": "jk530", "nome": "Jinko JKM530M-72HL4-TV", "grupo": "antiga", "pmax": 530.0, "voc": 49.35, "vmp": 40.71, "isc": 13.71, "imp": 13.02, "bVoc": -0.256, "gPmax": -0.322, "coefOk": true, "fonte": "Base CEC/NREL (SAM 2026.7.3), modelo listado no site da PHB"}, {"id": "jk525", "nome": "Jinko JKM525M-72HL4-TV", "grupo": "antiga", "pmax": 525.0, "voc": 49.27, "vmp": 40.61, "isc": 13.64, "imp": 12.93, "bVoc": -0.256, "gPmax": -0.322, "coefOk": true, "fonte": "Base CEC/NREL (SAM 2026.7.3), modelo listado no site da PHB"}, {"id": "jk460", "nome": "Jinko JKM460M-60HL4-V", "grupo": "antiga", "pmax": 460.0, "voc": 41.48, "vmp": 34.2, "isc": 14.01, "imp": 13.45, "bVoc": -0.304, "gPmax": -0.397, "coefOk": true, "fonte": "Base CEC/NREL (SAM 2026.7.3), modelo listado no site da PHB"}, {"id": "jk455", "nome": "Jinko JKM455M-60HL4-V", "grupo": "antiga", "pmax": 455.0, "voc": 41.33, "vmp": 34.06, "isc": 13.93, "imp": 13.36, "bVoc": -0.304, "gPmax": -0.397, "coefOk": true, "fonte": "Base CEC/NREL (SAM 2026.7.3), modelo listado no site da PHB"}, {"id": "lg450", "nome": "Longi LR4-72HPH-450M", "grupo": "antiga", "pmax": 450.0, "voc": 49.3, "vmp": 41.5, "isc": 11.6, "imp": 10.85, "bVoc": -0.265, "gPmax": -0.334, "coefOk": true, "fonte": "Base CEC/NREL (SAM 2026.7.3), modelo listado no site da PHB"}, {"id": "lg445", "nome": "Longi LR4-72HBD-445M", "grupo": "antiga", "pmax": 445.0, "voc": 49.4, "vmp": 41.2, "isc": 11.52, "imp": 10.8, "bVoc": -0.259, "gPmax": -0.331, "coefOk": true, "fonte": "Base CEC/NREL (SAM 2026.7.3), modelo listado no site da PHB"}, {"id": "jk435", "nome": "Jinko JKM435M-6TL4-V", "grupo": "antiga", "pmax": 435.0, "voc": 40.94, "vmp": 33.62, "isc": 13.67, "imp": 12.94, "bVoc": -0.298, "gPmax": -0.403, "coefOk": true, "fonte": "Base CEC/NREL (SAM 2026.7.3), modelo listado no site da PHB"}, {"id": "ja410", "nome": "JA Solar JAM72S10-410/MR", "grupo": "antiga", "pmax": 410.0, "voc": 50.12, "vmp": 41.88, "isc": 10.45, "imp": 9.79, "bVoc": -0.267, "gPmax": -0.349, "coefOk": true, "fonte": "Base CEC/NREL (SAM 2026.7.3), modelo listado no site da PHB"}, {"id": "byd335", "nome": "BYD 335P6K-36", "grupo": "antiga", "pmax": 335.0, "voc": 47.28, "vmp": 37.35, "isc": 9.39, "imp": 8.97, "bVoc": -0.301, "gPmax": -0.383, "coefOk": true, "fonte": "Base CEC/NREL (SAM 2026.7.3), modelo listado no site da PHB"}];

// ---------------------------------------------------------------- CARGAS
const TIPOS = {
 res:{nome:"Resistiva (chuveiro, ferro, forno)", fp:1, k:1},
 ele:{nome:"Eletrônica / LED / TV", fp:0.95, k:1},
 comp:{nome:"Compressor (geladeira, freezer, ar)", fp:0.8, k:3},
 mot:{nome:"Motor / bomba (partida direta)", fp:0.8, k:5},
 inv:{nome:"Motor com inversor de frequência / soft-starter", fp:0.9, k:1.5}};
const PERIODOS = {
 todo:{nome:"O dia todo (0 a 24 h)", ini:0, fim:24},
 dia:{nome:"De dia (6 às 18 h)", ini:6, fim:18},
 manha:{nome:"Manhã (6 às 12 h)", ini:6, fim:12},
 tarde:{nome:"Tarde (12 às 18 h)", ini:12, fim:18},
 ponta:{nome:"Fim de tarde e noite (17 às 22 h)", ini:17, fim:22},
 noite:{nome:"Noite (18 às 6 h)", ini:18, fim:30},
 madru:{nome:"Madrugada (0 às 6 h)", ini:0, fim:6}};
// Valores típicos para começar a lista: conferir na plaqueta do aparelho
const BIBLIO = [
 ["Lâmpada LED", 10, 6, "ponta", "ele"], ["Geladeira (média do compressor)", 150, 10, "todo", "comp"], ["Freezer horizontal", 200, 12, "todo", "comp"],
 ["TV LED 43\"", 90, 5, "ponta", "ele"], ["Roteador / modem", 12, 24, "todo", "ele"], ["Notebook", 65, 4, "dia", "ele"],
 ["Ventilador", 120, 8, "noite", "ele"], ["Ar-condicionado 9.000 BTU inverter", 820, 8, "noite", "comp"], ["Ar-condicionado 12.000 BTU inverter", 1100, 8, "noite", "comp"],
 ["Micro-ondas", 1300, 0.3, "dia", "ele"], ["Máquina de lavar", 500, 1, "manha", "mot"], ["Ferro de passar", 1000, 0.5, "manha", "res"],
 ["Chuveiro elétrico", 5500, 0.5, "ponta", "res"], ["Bomba d'água 1/2 cv", 600, 1, "manha", "mot"], ["Bomba d'água 1 cv", 1100, 1, "manha", "mot"],
 ["Cerca elétrica", 10, 24, "todo", "ele"], ["Câmeras + DVR", 40, 24, "todo", "ele"], ["Computador de mesa", 200, 6, "dia", "ele"]];

function cargaNorm(c) {
 const t = TIPOS[c.tipo] || TIPOS.ele;
 return {nome:c.nome||"Carga", w:+c.w||0, qtd:Math.max(0,+c.qtd||0), h:Math.max(0,+c.h||0), per:PERIODOS[c.per]?c.per:"todo",
  tipo:TIPOS[c.tipo]?c.tipo:"ele", fp:+(c.fp||t.fp), k:+(c.k||t.k), junto:c.junto!==false, critica:c.critica!==false};
}
// Perfil médio em 96 intervalos de 15 min (W). Cada carga é espalhada no seu período.
function perfilCargas(cargas, filtro) {
 const p = new Array(96).fill(0);
 for (const c0 of cargas) {
  const c = cargaNorm(c0); if (filtro && !filtro(c)) continue;
  const P = PERIODOS[c.per], len = P.fim - P.ini, h = Math.min(c.h, len);
  if (!(c.w * c.qtd * h > 0)) continue;
  const wMed = c.w * c.qtd * h / len;
  for (let s = 0; s < 96; s++) {
   const t = s / 4 + 0.125; // meio do intervalo
   const tt = t < P.ini ? t + 24 : t;
   if (tt >= P.ini && tt < P.fim) p[s] += wMed;
  }
 }
 return p;
}
const somaWh = (p, h0, h1) => { let e = 0; for (let s = 0; s < 96; s++) { const t = s/4; const tt = t < h0 ? t + 24 : t; if (tt >= h0 && tt < h1) e += p[s] * 0.25; } return e; };
function resumoCargas(cargas, filtro) {
 const lst = cargas.map(cargaNorm).filter(c => !filtro || filtro(c));
 const perfil = perfilCargas(lst);
 let eDia = 0, wInst = 0, vaJunto = 0, wJunto = 0, maiorPartida = null;
 for (const c of lst) {
  eDia += c.w * c.qtd * Math.min(c.h, PERIODOS[c.per].fim - PERIODOS[c.per].ini);
  wInst += c.w * c.qtd;
  if (c.junto && c.qtd > 0) {
   vaJunto += c.w * c.qtd / c.fp; wJunto += c.w * c.qtd;
   const vaUm = c.w / c.fp, extra = vaUm * (c.k - 1);
   if (c.k > 1 && (!maiorPartida || extra > maiorPartida.extra)) maiorPartida = {nome:c.nome, va:vaUm, k:c.k, extra};
  }
 }
 const vaSurto = vaJunto + (maiorPartida ? maiorPartida.extra : 0);
 return {lista:lst, perfil, eDia, eNoite:somaWh(perfil, 17, 31), wInst, wJunto, vaJunto, vaSurto, maiorPartida, pMed:eDia/24};
}
// Maior energia em uma janela móvel de H horas (pior trecho de uma falta de energia)
function piorJanela(perfil, H) {
 const n = Math.round(H * 4); if (n <= 0) return 0; if (n >= 96) return perfil.reduce((a,b)=>a+b,0)*0.25*(H/24);
 let best = 0; for (let s = 0; s < 96; s++) { let e = 0; for (let k = 0; k < n; k++) e += perfil[(s + k) % 96]; best = Math.max(best, e * 0.25); }
 return best;
}

// ---------------------------------------------------------------- FV
// Forma de seno de 6 h às 18 h, com a área igual à HSP (kWh/kWp por dia)
function formaFV() { const f = new Array(96).fill(0); let s0 = 0; for (let s = 0; s < 96; s++) { const t = s/4 + 0.125; if (t > 6 && t < 18) { f[s] = Math.sin(Math.PI * (t - 6) / 12); s0 += f[s] * 0.25; } } return f.map(x => x / s0); }
const FORMA = formaFV();
const perfilFV = (wp, hsp, pr) => FORMA.map(x => x * wp * hsp * pr); // W por intervalo

function tempModulo(m, tMin, tMaxAmb) {
 const tCel = tMaxAmb + 30; // célula ≈ ambiente + 30 °C em sol forte (aproximação)
 const vocFrio = m.voc * (1 + m.bVoc / 100 * (tMin - 25));
 const vmpQuente = m.vmp * (1 + m.gPmax / 100 * (tCel - 25)); // usa o coef. de Pmax para Vmp (conservador)
 const vmpFrio = m.vmp * (1 + m.gPmax / 100 * (tMin - 25));
 return {vocFrio, vmpQuente, vmpFrio, tCel};
}
// Arranjo de strings para um inversor e uma quantidade de placas
function strings(inv, m, nPlacas, tMin, tMax, qtdInv) {
 const r = {ok:true, avisos:[], erros:[]};
 const T = tempModulo(m, tMin, tMax); Object.assign(r, T);
 qtdInv = qtdInv || 1;
 const vMax = Math.min(inv.vdcMax || Infinity, (inv.vocLim || Infinity));
 if (!inv.vdcMax || !inv.mpptMin || !inv.mpptMax) { r.ok = false; r.erros.push("Faixa de tensão CC do inversor não consta no datasheet: conferir antes de montar as strings."); return r; }
 r.nsMax = Math.floor(Math.min(inv.vdcMax / T.vocFrio, inv.mpptMax / T.vmpFrio));
 r.nsMin = Math.ceil(inv.mpptMin / T.vmpQuente);
 if (r.nsMax < r.nsMin) { r.ok = false; r.erros.push("Nenhuma quantidade de placas em série cabe na faixa do inversor."); return r; }
 // strings possíveis por MPPT (corrente)
 const porMppt = inv.mppt.map(x => {
  let n = x.str || 1;
  if (x.isc) n = Math.min(n, Math.floor(x.isc / m.isc + 1e-9));
  return Math.max(0, n);
 });
 const maxStr = porMppt.reduce((a,b)=>a+b,0) * qtdInv;
 if (maxStr === 0) { r.ok = false; r.erros.push("A corrente de curto da placa passa do limite do MPPT."); return r; }
 const nAlvo = Math.max(1, nPlacas);
 let best = null;
 for (let ns = r.nsMax; ns >= r.nsMin; ns--) {
  const S = Math.ceil(nAlvo / ns); if (S > maxStr) continue;
  const tot = S * ns, sobra = tot - nAlvo;
  if (!best || sobra < best.sobra || (sobra === best.sobra && S < best.S)) best = {ns, S, tot, sobra};
 }
 if (!best) { // não cabe: usa o máximo
  r.ok = false; r.erros.push(`Não cabem ${nAlvo} placas: o máximo é ${maxStr} strings de ${r.nsMax} placas (${maxStr*r.nsMax} placas).`);
  best = {ns:r.nsMax, S:maxStr, tot:maxStr*r.nsMax, sobra:0};
 }
 Object.assign(r, best);
 // distribui as strings pelos MPPTs (do maior para o menor)
 const dist = []; let falta = best.S;
 for (let q = 0; q < qtdInv; q++) inv.mppt.forEach((x, i) => dist.push({inv:q+1, mppt:i+1, n:0, cap:porMppt[i], i:x.i, isc:x.isc}));
 while (falta > 0) { const c = dist.filter(d => d.n < d.cap).sort((a,b)=> (a.n/a.cap)-(b.n/b.cap))[0]; if (!c) break; c.n++; falta--; }
 r.dist = dist;
 r.vocString = best.ns * T.vocFrio; r.vmpQuenteString = best.ns * T.vmpQuente;
 for (const d of dist) if (d.n && d.i && d.n * m.imp > 1.2 * d.i) { r.ok = false; r.erros.push(`MPPT ${d.mppt}${qtdInv>1?" do inversor "+d.inv:""}: ${d.n} string(s) dão ${(d.n*m.imp).toFixed(1)} A, bem acima dos ${d.i} A do MPPT. Placa de corrente alta demais para esse inversor (perde muita geração).`); }
 else if (d.n && d.i && d.n * m.imp > d.i + 1e-9) r.avisos.push(`MPPT ${d.mppt}${qtdInv>1?" do inversor "+d.inv:""}: ${d.n} string(s) dão ${(d.n*m.imp).toFixed(1)} A, acima dos ${d.i} A do MPPT. O inversor corta o excesso (perde um pouco de geração).`);
 if (inv.vocMicro && r.vocString > inv.vocMicro) r.avisos.push(`Voc no frio da string = ${r.vocString.toFixed(0)} V. O manual ESLD recomenda Voc abaixo de ${inv.vocMicro} V quando há microrrede (acoplamento CA).`);
 return r;
}

// ---------------------------------------------------------------- SIMULAÇÃO DE UM DIA (15 min)
// Fluxo: FV atende a carga -> sobra carrega a bateria -> resto é cortado (off-grid e grid zero) ou injetado (retrofit com injeção)
// Falta: bateria -> rede (grid zero e retrofit) ou déficit (off-grid)
function simula(o) {
 const dt = 0.25, cap = o.capWh, socMinWh = 0; // cap = energia disponível entre SOC mínimo e 100 %
 let e = cap * (o.socIni != null ? o.socIni : 1);
 const out = [];
 let tot = null;
 for (let d = 0; d < 3; d++) {
  tot = {carga:0, fvUsada:0, fvCortada:0, injetada:0, rede:0, deficit:0, carga_bat:0, desc_bat:0, eMin:e, eMax:e};
  for (let s = 0; s < 96; s++) {
   const L = o.carga[s];
   const fv = (o.fvDC ? o.fvDC[s] * o.effFV : 0) + (o.fvCA ? o.fvCA[s] : 0);
   const direto = Math.min(fv, L);
   let sobra = fv - direto, falta = L - direto;
   // carga da bateria
   const espaco = (cap - e) / o.effCarga / dt;
   const pc = Math.max(0, Math.min(sobra, o.pCarga, espaco));
   e += pc * o.effCarga * dt; sobra -= pc;
   if (o.injeta) tot.injetada += sobra * dt; else tot.fvCortada += sobra * dt;
   // descarga
   const disp = (e - socMinWh) * o.effDesc / dt;
   const lim = o.cargaBat ? Math.min(falta, o.cargaBat[s]) : falta; // bateria só atende as cargas do backup
   const pd = Math.max(0, Math.min(lim, o.pDesc, disp));
   e -= pd / o.effDesc * dt; falta -= pd;
   if (o.modo === "offgrid") tot.deficit += falta * dt; else tot.rede += falta * dt;
   tot.carga += L * dt; tot.fvUsada += (direto + pc) * dt; tot.carga_bat += pc * dt; tot.desc_bat += pd * dt;
   tot.eMin = Math.min(tot.eMin, e); tot.eMax = Math.max(tot.eMax, e);
   if (d === 2) out.push({L, fv, e, soc: cap > 0 ? e / cap : 0});
  }
 }
 return {serie:out, tot, cap};
}

// ---------------------------------------------------------------- CABO E PROTEÇÃO CC
const SEC = [1.5,2.5,4,6,10,16,25,35,50,70,95,120,150,185,240];
// NBR 5410 Tab. 37, cobre, EPR/XLPE 90 °C, método C, 2 condutores carregados (conferir na norma)
const IZ_C = [24,33,45,58,80,107,138,171,209,269,328,382,441,506,599];
// IEC 60228, cobre flexível classe 5, Ω/km a 20 °C
const R20F = [13.3,7.98,4.95,3.30,1.91,1.21,0.780,0.554,0.386,0.272,0.206,0.161,0.129,0.106,0.0801];
const DISJ_CC = [16,20,25,32,40,50,63,80,100,125,160,200,250,315,400,500,630,800];
function caboCC(I, L, V, quedaMax, secMin) {
 const rT = r => r * (1 + 0.00393 * (70 - 20));
 for (let i = 0; i < SEC.length; i++) {
  if (secMin && SEC[i] < secMin) continue;
  if (IZ_C[i] < I) continue;
  const dv = 2 * L * I * rT(R20F[i]) / 1000, pct = dv / V * 100;
  if (pct <= quedaMax) return {sec:SEC[i], iz:IZ_C[i], dv, pct};
 }
 return null;
}
const proxDisj = I => DISJ_CC.find(x => x >= I) || null;

// ---------------------------------------------------------------- DIMENSIONAMENTO
const PADRAO = {
 modo:"offgrid", rede:"m220", hsp:4.0, pr:0.80, tMin:10, tMax:38, diasAut:1, diasRec:5, socMin:30, margem:10, fracNoite:100,
 horasBackup:4, objetivo:"backup", kwpExist:0, pOnGrid:0, injeta:true, effCarga:0.95, effDesc:0.98, vBaixa:48, caboL:2, caboQueda:1,
 inv:"auto", qtdInv:0, bat:"auto", nBat:0, mod:{id:"ronma620", nome:"Ronma 620 W bifacial (frame composite)", pmax:620, voc:49.60, vmp:41.40, isc:15.91, imp:14.99, bVoc:-0.30, gPmax:-0.35, coefOk:false},
 precoBanco:0, tarifaPonta:0, tarifaFora:0, anosBat:10};

function compatBat(bat, inv) {
 if (bat.hv !== !!inv.hv) return null;
 return bat.compat[inv.linha] || null;
}
function batAuto(inv, bats) {
 const ord = ["lynxu","lynxa","lynx54","bats"];
 const lst = ord.map(id => bats.find(b => b.id === id)).filter(Boolean);
 return lst.find(b => compatBat(b, inv) === "ok") || lst.find(b => compatBat(b, inv) === "conferir") || null;
}

// Requisitos de energia e potência conforme o tipo de sistema
function requisitos(p, cargas) {
 const todas = resumoCargas(cargas);
 const usaCrit = p.modo !== "offgrid" && cargas.some(c => cargaNorm(c).critica) && cargas.some(c => !cargaNorm(c).critica);
 const bk = usaCrit ? resumoCargas(cargas, c => c.critica) : todas;
 const R = {todas, bk, usaCrit, linhas:[]};
 if (p.modo === "offgrid") {
  R.eBatCA = p.diasAut > 0 ? Math.max(todas.eNoite, todas.eDia * p.diasAut) : todas.eNoite;
  R.linhas.push(p.diasAut > 0 ? `Energia que a bateria entrega = maior entre a noite (${kwh(todas.eNoite)}) e ${p.diasAut} dia(s) sem sol × ${kwh(todas.eDia)} = ${kwh(R.eBatCA)}`
   : `Energia que a bateria entrega = consumo das 17 h às 7 h = ${kwh(R.eBatCA)}`);
 } else if (p.modo === "gridzero") {
  R.eBatCA = bk.eNoite * p.fracNoite / 100;
  R.linhas.push(`Energia que a bateria entrega = ${p.fracNoite}% do consumo das 17 h às 7 h${usaCrit?" (cargas no backup)":""} (${kwh(bk.eNoite)}) = ${kwh(R.eBatCA)}`);
 } else {
  const eQueda = piorJanela(bk.perfil, p.horasBackup);
  const eNoite = p.objetivo === "noite" ? bk.eNoite : 0;
  R.eQueda = eQueda; R.eBatCA = Math.max(eQueda, eNoite);
  R.linhas.push(`Queda de energia de ${p.horasBackup} h no pior horário das cargas no backup = ${kwh(eQueda)}` + (p.objetivo === "noite" ? `; uso à noite (17 h às 7 h) = ${kwh(eNoite)}; vale o maior = ${kwh(R.eBatCA)}` : ""));
 }
 return R;
}

function avaliaInversor(p, R, inv, qtd) {
 const out = {inv, qtd, erros:[], avisos:[], oks:[]};
 const sBk = inv.sBk * qtd, sPico = inv.sPico ? inv.sPico * qtd : null;
 if (!inv.redes.includes(p.rede)) out.erros.push(`${inv.id} não é para ${REDES[p.rede].nome}.`);
 if (p.modo !== "offgrid" && inv.tipo !== "hibrido") out.erros.push(`${inv.id} é só off-grid: não trabalha ligado à rede.`);
 if (qtd > 1 && !(inv.paralelo >= qtd)) out.erros.push(`${inv.id}: paralelo de ${qtd} unidades não consta no manual.`);
 if (qtd > 1 && inv.linha === "ESLD" && p.modo === "retrofit") out.erros.push("O manual ESLD diz que inversores em paralelo não aceitam inversor on-grid (microrrede).");
 const va = R.bk.vaJunto, vs = R.bk.vaSurto;
 if (va > sBk) out.erros.push(`Cargas ligadas juntas = ${fmt(va/1000,1)} kVA, acima dos ${fmt(sBk/1000,1)} kVA do backup.`);
 else if (va > 0.8 * sBk) out.avisos.push(`Cargas ligadas juntas usam ${pct(va/sBk)} do backup (acima de 80%: pouca folga, inversor esquenta).`);
 else out.oks.push(`Backup ${fmt(sBk/1000,1)} kVA para ${fmt(va/1000,1)} kVA de cargas juntas (${pct(va/sBk)}).`);
 if (sPico == null) out.avisos.push(`Pico de partida do ${inv.id} não consta no datasheet: conferir para a partida de ${R.bk.maiorPartida ? R.bk.maiorPartida.nome : "motores"}.`);
 else if (vs > sPico) out.erros.push(`Partida de ${R.bk.maiorPartida ? R.bk.maiorPartida.nome : "motor"}: pico estimado ${fmt(vs/1000,1)} kVA, acima dos ${fmt(sPico/1000,1)} kVA por ${inv.tPico} s do inversor.`);
 else if (R.bk.maiorPartida) out.oks.push(`Partida de ${R.bk.maiorPartida.nome}: ${fmt(vs/1000,1)} kVA de pico estimado, o inversor dá ${fmt(sPico/1000,1)} kVA por ${inv.tPico} s.`);
 if (p.modo === "gridzero") {
  if (inv.zero === true) out.oks.push("Limitação de injeção (grid zero) com o TC/medidor do inversor, ajustada no aplicativo.");
  else if (inv.zero === "conferir") out.avisos.push(`Grid zero: o manual do ${inv.id} que eu li não descreve a limitação de injeção. Conferir com a PHB antes de vender.`);
  else out.erros.push(`${inv.id} não faz grid zero.`);
 }
 if (p.modo === "retrofit") {
  const pOn = p.pOnGrid * 1000;
  if (inv.acopla === true) {
   if (pOn > inv.pNom * qtd) out.erros.push(`Inversor on-grid existente de ${fmt(p.pOnGrid,1)} kW passa dos ${fmt(inv.pNom*qtd/1000,1)} kW do híbrido. O manual exige on-grid ≤ híbrido.`);
   else if (pOn > 0) out.oks.push(`On-grid existente ${fmt(p.pOnGrid,1)} kW ≤ híbrido ${fmt(inv.pNom*qtd/1000,1)} kW (regra do manual para acoplamento CA).`);
  } else if (inv.acopla === "conferir") out.avisos.push(`Acoplamento CA de inversor on-grid no ${inv.id}: não achei no manual. Conferir com a PHB.`);
  else out.erros.push(`${inv.id} não faz acoplamento CA com o inversor on-grid existente.`);
 }
 return out;
}

// 0 = dados completos | 1 = algum item a conferir | 2 = falta dado essencial (faixa CC, pico com motor)
function nivelDados(inv, R, p) {
 if (p && ((p.modo === "gridzero" && inv.zero !== true) || (p.modo === "retrofit" && inv.acopla !== true))) return 2;
 if (!inv.vdcMax || !inv.mpptMin || (R.bk.maiorPartida && !inv.sPico)) return 2;
 if (inv.zero === "conferir" || inv.acopla === "conferir" || inv.mppt.some(x => !x.isc) || !inv.iDis) return 1;
 return 0;
}
function escolheInversor(p, R, invs) {
 const cand = [];
 for (const inv of invs) {
  const maxQ = inv.paralelo > 1 ? Math.min(inv.paralelo, 4) : 1;
  for (let q = 1; q <= maxQ; q++) {
   const a = avaliaInversor(p, R, inv, q);
   if (!a.erros.length) { cand.push(a); break; }
   if (q === maxQ) cand.push(a);
  }
 }
 for (const a of cand) a.nivel = a.erros.length ? 3 : nivelDados(a.inv, R, p);
 const bons = cand.filter(a => a.nivel < 3).sort((x, y) => ((x.nivel>=2) - (y.nivel>=2)) || (x.inv.pNom * x.qtd - y.inv.pNom * y.qtd) || (x.avisos.length - y.avisos.length));
 const pref = bons.filter(a => a.nivel < 2);
 const ordem = pref.concat(bons.filter(a => a.nivel >= 2));
 return {escolhido:ordem[0] || null, ordem, candidatos:cand};
}

function dimensionaBanco(p, R, inv, qtdInv, bat, nFixo) {
 const B = {bat, linhas:[], erros:[], avisos:[], oks:[]};
 const effBk = inv.effBk || 0.9;
 B.eUtilReq = R.eBatCA / (effBk * p.effDesc) * (1 + p.margem / 100);
 B.linhas.push(`Energia útil necessária = ${kwh(R.eBatCA)} ÷ (${fmt(effBk*100,1)}% inversor × ${fmt(p.effDesc*100,0)}% descarga) × (1 + ${p.margem}% de margem para envelhecimento) = ${kwh(B.eUtilReq)}`);
 const eMod = Math.min(bat.eUtil, bat.eNom * (1 - p.socMin / 100));
 B.eMod = eMod;
 B.linhas.push(`Energia que cada módulo dá = mínimo entre ${fmt(bat.eUtil,2)} kWh úteis do datasheet e ${fmt(bat.eNom,2)} kWh × (100% − ${p.socMin}% de SOC mínimo) = ${fmt(eMod,2)} kWh`);
 const pCont = R.bk.wJunto * (p.modo === "offgrid" ? 1 : 1);
 const pDescReq = Math.min(pCont, inv.sBk * qtdInv) / effBk; // potência CC que sai da bateria
 const pSurtoW = Math.min(R.bk.vaSurto * 0.8, (inv.sPico || inv.sBk) * qtdInv) / effBk;
 if (!bat.hv) {
  const nE = Math.ceil(B.eUtilReq / 1000 / eMod - 1e-9);
  const iDis = pDescReq / p.vBaixa, iSur = pSurtoW / p.vBaixa;
  B.iDis = iDis; B.iSur = iSur;
  let nI = 0, nS = 0;
  if (bat.iDisNom) nI = Math.ceil(iDis / bat.iDisNom - 1e-9);
  if (bat.iPico) nS = Math.ceil(iSur / bat.iPico - 1e-9);
  B.linhas.push(`Por energia: ${kwh(B.eUtilReq)} ÷ ${fmt(eMod,2)} kWh = ${nE} módulo(s)`);
  if (bat.iDisNom) B.linhas.push(`Por corrente: ${fmt(pDescReq,0)} W ÷ ${p.vBaixa} V = ${fmt(iDis,0)} A ÷ ${bat.iDisNom} A por módulo = ${nI} módulo(s)`);
  else B.avisos.push(`Corrente de descarga do ${bat.nome} não consta na página: conferir quantos módulos aguentam ${fmt(iDis,0)} A.`);
  if (bat.iPico) B.linhas.push(`Por partida: ${fmt(pSurtoW,0)} W ÷ ${p.vBaixa} V = ${fmt(iSur,0)} A ÷ ${bat.iPico} A de pico (${bat.tPico} s) = ${nS} módulo(s)`);
  B.nCalc = Math.max(1, nE, nI, nS);
  B.n = nFixo > 0 ? nFixo : B.nCalc;
  if (nFixo > 0 && nFixo < B.nCalc) B.erros.push(`Você fixou ${nFixo} módulo(s), mas o cálculo pede ${B.nCalc}.`);
  if (bat.parMax && B.n > bat.parMax) B.erros.push(`${B.n} módulos passa do máximo de ${bat.parMax} em paralelo do ${bat.nome}.`);
  B.eNom = B.n * bat.eNom; B.eDisp = B.n * eMod;
  // carga
  const iChInv = (inv.iCh || 0) * qtdInv;
  if (bat.iChNom && iChInv > B.n * bat.iChNom) {
   const lim = B.n * bat.iChNom;
   if (bat.iChMax && iChInv > B.n * bat.iChMax) B.avisos.push(`O inversor carrega até ${iChInv} A e ${B.n} módulo(s) aceitam no máximo ${B.n*bat.iChMax} A. Limite a corrente de carga em ${lim} A no inversor (o BMS pela CAN costuma limitar, mas confira na partida).`);
   else B.avisos.push(`Ajuste a corrente de carga em até ${lim} A (${bat.iChNom} A nominais por módulo). O inversor permite ${iChInv} A.`);
   B.iChUso = lim;
  } else B.iChUso = iChInv || null;
  if (bat.iDisMax && iDis > B.n * bat.iDisMax) B.erros.push(`Descarga de ${fmt(iDis,0)} A passa dos ${B.n*bat.iDisMax} A dos módulos.`);
  if (inv.iDis && iDis > inv.iDis * qtdInv) B.avisos.push(`A carga pede ${fmt(iDis,0)} A da bateria e o inversor descarrega até ${inv.iDis*qtdInv} A: a bateria vai limitar a potência (falta parte da carga vir das placas).`);
  if (inv.linha === "ES-D" && bat.ah && B.n * bat.ah < 100) B.avisos.push("Manual ES-D: com saída para a rede, o banco precisa ter 100 Ah ou mais.");
  B.pCargaMax = (B.iChUso || 0) * bat.vNom;
  B.pDescMax = Math.min(inv.iDis ? inv.iDis * qtdInv * p.vBaixa : Infinity, bat.iDisNom ? B.n * bat.iDisNom * p.vBaixa : Infinity, inv.sBk * qtdInv / effBk);
  B.iProj = Math.max(iDis, B.iChUso || 0);
  B.vSis = bat.vNom;
 } else {
  // Alta tensão: torres de 3 a 11 módulos em série; tensão dentro da faixa do inversor
  const nE = Math.ceil(B.eUtilReq / 1000 / eMod - 1e-9);
  const inputs = inv.batIn || 1, iIn = inv.iDis || 50;
  let mMin = bat.modMin;
  while (mMin <= bat.modMax && (mMin * bat.vMin < inv.batV[0] || mMin * bat.vMax > inv.batV[1])) mMin++;
  if (inv.v380) mMin = Math.max(mMin, 5);
  const mMax = Math.min(bat.modMax, Math.floor(inv.batV[1] / bat.vMax));
  if (mMin > mMax) { B.erros.push("Nenhuma torre cabe na faixa de tensão de bateria do inversor."); B.n = 0; return B; }
  // menor nº de módulos que atende energia e potência: potência por torre = módulos × 51,2 V × min(110 A, 50 A por entrada)
  let melhor = null;
  for (let T = 1; T <= bat.torresMax; T++) for (let m = mMin; m <= mMax; m++) {
   const n = T * m; if (n < nE) continue;
   const iTot = Math.min(T * bat.iDisMax, inputs * iIn);
   const pBat = Math.min(inv.pBat * qtdInv, m * bat.vNom * iTot);
   if (pBat + 1 < pDescReq) continue;
   if (!melhor || n < melhor.n || (n === melhor.n && T < melhor.T)) melhor = {T, m, n, pBat};
  }
  if (!melhor) { B.erros.push("Nenhuma combinação de torres atende energia e potência com esse inversor."); B.n = 0; return B; }
  if (nFixo > 0) { const m = Math.min(mMax, Math.max(mMin, nFixo)); melhor = {T:1, m, n:m, pBat:Math.min(inv.pBat*qtdInv, m*bat.vNom*Math.min(bat.iDisMax, inputs*iIn))}; if (m < nE) B.erros.push(`Você fixou ${nFixo} módulo(s), mas a energia pede ${nE}.`); }
  Object.assign(B, {torres:melhor.T, porTorre:melhor.m, n:melhor.n, nCalc:melhor.n});
  B.vTorre = melhor.m * bat.vNom; B.vFaixa = [melhor.m * bat.vMin, melhor.m * bat.vMax];
  B.linhas.push(`Por energia: ${kwh(B.eUtilReq)} ÷ ${fmt(eMod,2)} kWh = ${nE} módulo(s)`);
  B.linhas.push(`Torre de ${melhor.m} módulos = ${fmt(B.vTorre,1)} V nominal (${fmt(B.vFaixa[0],1)} a ${fmt(B.vFaixa[1],1)} V), dentro de ${inv.batV[0]} a ${inv.batV[1]} V do inversor${inv.v380?"; mínimo de 5 módulos nos inversores de 380 V":""}`);
  B.linhas.push(`Potência da bateria = ${melhor.m} × 51,2 V × ${Math.min(melhor.T*bat.iDisMax, inputs*iIn)} A (limite de ${iIn} A por entrada do inversor) = ${fmt(Math.min(melhor.m*bat.vNom*Math.min(melhor.T*bat.iDisMax, inputs*iIn), 1e9)/1000,1)} kW, limitada a ${fmt(inv.pBat*qtdInv/1000,1)} kW do inversor`);
  B.eNom = B.n * bat.eNom; B.eDisp = B.n * eMod; B.pDescMax = melhor.pBat; B.pCargaMax = melhor.pBat;
  B.iProj = Math.min(melhor.T * bat.iDisMax, inputs * iIn) / inputs; B.vSis = B.vTorre;
  B.avisos.push("Bateria de alta tensão: CC acima de 120 V, sem segurança ao toque. Exige chave e disjuntor CC próprios, EPI e procedimento da NR-10.");
  if (melhor.T > 1) B.avisos.push(`${melhor.T} torres em paralelo: todas com a mesma quantidade de módulos.`);
 }
 return B;
}

function dimensiona(p0, cargas, bancos) {
 const p = Object.assign({}, PADRAO, p0, {mod:Object.assign({}, PADRAO.mod, p0 && p0.mod)});
 const invs = (bancos && bancos.inv) || INV, bats = (bancos && bancos.bat) || BAT;
 const res = {p, alertas:[], memorial:[]};
 const R = requisitos(p, cargas); res.R = R;
 if (!R.todas.lista.length || R.todas.eDia <= 0) { res.vazio = true; return res; }
 // inversor
 let esc;
 if (p.inv === "auto") esc = escolheInversor(p, R, invs);
 else { const inv = invs.find(x => x.id === p.inv); const a = inv ? avaliaInversor(p, R, inv, Math.max(1, p.qtdInv || 1)) : null; esc = {escolhido:a, ordem:a?[a]:[], candidatos:[]}; }
 res.candidatos = esc.candidatos;
 if (!esc.escolhido) { res.alertas.push({n:"bad", t:"Nenhum inversor da lista atende essas cargas nessa rede. Diminua as cargas ligadas juntas, troque a rede ou use mais de um inversor."}); return res; }
 // no automático, pula o inversor que dá erro de string ou de bateria e tenta o próximo
 let primeiro = null;
 for (const A of esc.ordem) {
  const r = completa(Object.assign({}, res, {alertas:res.alertas.slice()}), p, R, A, bats);
  if (!primeiro) primeiro = r;
  if (!r.alertas.some(a => a.n === "bad") || p.inv !== "auto") return r;
 }
 return primeiro;
}

function completa(res, p, R, A, bats) {
 res.A = A;
 const inv = A.inv, qtd = A.qtd;
 // bateria
 const bat = p.bat === "auto" ? batAuto(inv, bats) : bats.find(b => b.id === p.bat);
 const semBat = p.modo === "gridzero" && p.fracNoite <= 0;
 let B = null;
 if (!semBat) {
  if (!bat) res.alertas.push({n:"bad", t:`Não achei bateria compatível com o ${inv.id}.`});
  else {
   const c = compatBat(bat, inv);
   if (!c) res.alertas.push({n:"bad", t:`${bat.nome} não serve no ${inv.id} (${bat.hv ? "bateria de alta tensão" : "bateria de 48 V"} em inversor ${inv.hv ? "de alta tensão" : "de 48 V"}).`});
   else if (c === "conferir") res.alertas.push({n:"warn", t:`${bat.nome} com ${inv.id}: não está na lista de compatíveis do manual que eu li. Confirmar com a PHB.`});
   if (c) B = dimensionaBanco(p, R, inv, qtd, bat, p.nBat);
  }
 }
 res.B = B;
 // FV
 const effFV = 0.97;
 const effCiclo = (B ? p.effCarga * p.effDesc * (inv.effBk || 0.9) : 1);
 let eGerCA; const lFV = [];
 const eDiaFV = (p.modo === "offgrid" ? R.todas.eDia : (p.modo === "gridzero" ? R.todas.eDia : 0));
 if (p.modo === "offgrid") {
  const eBatDia = Math.min(R.todas.eNoite, R.eBatCA);
  const eRec = p.diasAut > 0 && p.diasRec > 0 ? Math.max(0, R.eBatCA - R.todas.eNoite) / p.diasRec : 0;
  eGerCA = (R.todas.eDia - eBatDia) + eBatDia / effCiclo + eRec / effCiclo;
  lFV.push(`Geração necessária (CA) = consumo direto de dia ${kwh(R.todas.eDia - eBatDia)} + noite pela bateria ${kwh(eBatDia)} ÷ ${pct(effCiclo)} de rendimento do ciclo` + (eRec ? ` + recarga dos dias sem sol ${kwh(R.eBatCA - R.todas.eNoite)} em ${p.diasRec} dias` : "") + ` = ${kwh(eGerCA)}`);
 } else if (p.modo === "gridzero") {
  const eBat = B ? R.eBatCA : 0;
  eGerCA = (R.todas.eDia - R.todas.eNoite) + eBat / effCiclo;
  lFV.push(`Geração útil (CA) = consumo de dia (7 h às 17 h) ${kwh(R.todas.eDia - R.todas.eNoite)} + carga da bateria ${kwh(eBat)} ÷ ${pct(effCiclo)} = ${kwh(eGerCA)}. Acima disso a geração é cortada (não injeta).`);
 } else if (p.modo === "hibrido") {
  // Sistema novo: as placas ficam no híbrido e compensam o consumo do mês pela geração distribuída
  const eBatNoite = p.objetivo === "noite" ? R.eBatCA : 0;
  const perdaBat = eBatNoite / effCiclo - eBatNoite;
  eGerCA = R.todas.eDia + perdaBat;
  lFV.push(`Geração para compensar o consumo = ${kwh(R.todas.eDia)} por dia` + (eBatNoite ? ` + perdas do ciclo da bateria ${kwh(perdaBat)}` : "") + ` = ${kwh(eGerCA)}. A sobra de dia vai para a bateria e depois para a rede (créditos).`);
  if (p.objetivo === "noite") res.alertas.push({n:"warn", t:"Com geração distribuída, o kWh guardado na bateria deixa de virar crédito. Só compensa se o kWh guardado sair mais barato que a diferença de tarifa à noite."});
 } else {
  const eBatNoite = p.objetivo === "noite" ? R.eBatCA : 0;
  const sobraExist = p.kwpExist * 1000 * p.hsp * p.pr * effFV - (R.todas.eDia - R.todas.eNoite);
  res.sobraExist = sobraExist;
  const precisa = eBatNoite / effCiclo;
  eGerCA = Math.max(0, precisa - Math.max(0, sobraExist));
  lFV.push(p.objetivo === "noite" ? `Carga diária da bateria = ${kwh(precisa)}. Sobra da usina existente de dia ≈ ${p.kwpExist} kWp × ${p.hsp} h × ${p.pr} × 97% − consumo de dia = ${kwh(sobraExist)}. Placas novas no híbrido para ${kwh(eGerCA)}.`
   : "Só backup: a bateria recarrega pela usina existente ou pela rede depois da queda. Placas novas são opcionais.");
  if (p.objetivo === "noite" && sobraExist > 0 && p.injeta) res.alertas.push({n:"warn", t:"Carregar a bateria com a sobra da usina reduz os créditos injetados na Energisa. Só compensa se o kWh guardado sair mais barato que o kWh comprado à noite."});
 }
 let wp = eGerCA > 0 ? eGerCA / (p.hsp * p.pr * effFV) : 0;
 lFV.push(`Potência de placas = ${kwh(eGerCA)} ÷ (${p.hsp} h de sol pleno × ${p.pr} de perdas FV × 97% do inversor) = ${fmt(wp/1000,2)} kWp`);
 const nPl = wp > 0 ? Math.ceil(wp / p.mod.pmax - 1e-9) : 0;
 let S = null;
 if (nPl > 0) {
  const mUso = Object.assign({}, p.mod);
  if (!(mUso.isc > 0)) { mUso.isc = +(mUso.imp * 1.07).toFixed(2); res.alertas.push({n:"warn", t:`A Isc da placa não consta: usei Imp × 1,07 = ${fmt(mUso.isc,2)} A. Confira no datasheet.`}); }
  if (p.mod.coefOk === false) res.alertas.push({n:"warn", t:`Coeficientes de temperatura da placa não estão na página da PHB: usei ${fmt(p.mod.bVoc,2)}%/°C na Voc e ${fmt(p.mod.gPmax,2)}%/°C na Pmax (valores conservadores, dão menos placas por string). Confira no datasheet.`});
  S = strings(inv, mUso, nPl, p.tMin, p.tMax, qtd);
  if (S.tot) lFV.push(`Arranjo: ${S.S} string(s) de ${S.ns} placas = ${S.tot} placas de ${p.mod.pmax} W = ${fmt(S.tot*p.mod.pmax/1000,2)} kWp`);
  S.erros.forEach(t => res.alertas.push({n:"bad", t}));
  S.avisos.forEach(t => res.alertas.push({n:"warn", t}));
  const wpFinal = (S.tot || nPl) * p.mod.pmax;
  const pvMax = inv.pvMax ? inv.pvMax * qtd : null;
  if (pvMax && wpFinal > pvMax) res.alertas.push({n:"bad", t:`${fmt(wpFinal/1000,2)} kWp passa do máximo de ${fmt(pvMax/1000,1)} kWp do ${inv.id}.`});
  else if (!pvMax && wpFinal > 1.5 * inv.pNom * qtd) res.alertas.push({n:"warn", t:`${fmt(wpFinal/1000,2)} kWp é mais de 1,5 vez a potência do inversor e o datasheet não dá o máximo de FV. Conferir com a PHB.`});
 }
 res.fv = {eGerCA, wp, nPl, S, linhas:lFV, wpFinal: S && S.tot ? S.tot * p.mod.pmax : nPl * p.mod.pmax};
 // simulação
 const cargaSim = (p.modo === "offgrid") ? R.todas.perfil : R.todas.perfil;
 const fvDC = perfilFV(res.fv.wpFinal, p.hsp, p.pr);
 const fvCA = p.modo === "retrofit" ? perfilFV(p.kwpExist * 1000, p.hsp, p.pr).map(x => x * effFV) : null;
 res.sim = simula({modo:p.modo, injeta:(p.modo === "retrofit" && p.injeta) || (p.modo === "hibrido" && p.injetaNovo !== false), carga:cargaSim, cargaBat: R.usaCrit ? R.bk.perfil : null, fvDC, fvCA, effFV,
  capWh: B && B.eDisp ? B.eDisp * 1000 : 0, effCarga:p.effCarga, effDesc:p.effDesc * (inv.effBk || 0.9),
  pCarga: B ? (B.pCargaMax || inv.pNom) : 0, pDesc: B && !((p.modo === "retrofit" || p.modo === "hibrido") && p.objetivo === "backup") ? (B.pDescMax || inv.sBk) : 0, socIni:1});
 // proteção CC da bateria
 if (B && B.n) {
  const Ip = B.iProj * 1.25;
  B.disj = proxDisj(Math.max(Ip, inv.disjMin || 0));
  B.disjLinha = `Disjuntor CC = 1,25 × ${fmt(B.iProj,0)} A = ${fmt(Ip,0)} A` + (inv.disjMin ? `, mínimo do manual ${inv.disjMin} A` : "") + ` → ${B.disj} A, ${bat.hv ? "≥ 1000 Vcc" : "≥ 60 Vcc"}`;
  B.cabo = caboCC(B.disj || Ip, p.caboL, B.vSis, p.caboQueda, inv.caboMin || 0);
  B.caboTxt = inv.caboMin ? `O manual pede no mínimo ${inv.caboMin} mm² do inversor até a bateria.` : "";
 }
 // alertas gerais
 const T = res.sim.tot;
 if (p.modo === "offgrid" && T.deficit > 1) res.alertas.push({n:"bad", t:`Na simulação do dia de projeto faltam ${kwh(T.deficit)}: aumente placas ou bateria.`});
 if (B && B.eDisp && res.sim.tot.eMin / (B.eDisp*1000) < 0.02 && p.modo !== "offgrid") res.alertas.push({n:"warn", t:"A bateria chega ao SOC mínimo no dia de projeto: a rede completa o restante."});
 const bombasNoite = R.todas.lista.filter(c => (c.tipo === "mot" || c.tipo === "inv") && c.w * c.qtd >= 1500 && ["noite","ponta","madru","todo"].includes(c.per));
 if (bombasNoite.length && B) {
  const eB = resumoCargas(bombasNoite).eNoite;
  if (eB > 0.3 * R.eBatCA) res.alertas.push({n:"warn", t:`Motores/bombas à noite (${bombasNoite.map(c=>c.nome).join(", ")}) respondem por ${pct(eB/Math.max(R.eBatCA,1))} da bateria. Bateria grande para bomba raramente se paga: compare com a rede (desconto de irrigação noturna, se o cliente tiver) ou com reservatório cheio de dia.`});
 }
 const chuveiro = R.todas.lista.find(c => c.tipo === "res" && c.w >= 4000);
 if (chuveiro && p.modo === "offgrid") res.alertas.push({n:"warn", t:`${chuveiro.nome} de ${fmt(chuveiro.w/1000,1)} kW pesa no inversor e na bateria. Aquecedor solar ou a gás reduz bastante o sistema.`});
 if (p.modo === "offgrid" && ["ESLD","ETL"].includes(inv.linha) && p.socMin < 30) res.alertas.push({n:"warn", t:`O manual ${inv.linha} recomenda SOC mínimo de 30% fora da rede (você usou ${p.socMin}%).`});
 if (p.modo !== "offgrid") res.alertas.push({n:"info", t:"Híbrido em paralelo com a rede precisa ser aprovado pela Energisa, mesmo sem injetar."});
 if (p.modo === "retrofit" && inv.acopla === true) res.alertas.push({n:"info", t:"No inversor on-grid existente: curva de redução por sobrefrequência com potência final 0% Pn, atraso 0 e histerese desligada (manual ETL/ESLD). Sem isso, a usina desarma o backup quando a rede cai."});
 if (bat && !bat.hv && B) res.alertas.push({n:"info", t:`Não misture modelos de bateria no mesmo banco. ${["ETL","ESLD"].includes(inv.linha) ? "O manual pede cabos de bateria e de comunicação com menos de 3 m. " : ""}${bat.ip}.`});
 if (bat && bat.hv && B) res.alertas.push({n:"info", t:`${bat.ip}. ${bat.nota380}`});
 // custo do kWh guardado: preço do banco ÷ energia que ele vai entregar na vida (uso do dia de projeto × 365 × anos, limitado aos ciclos)
 if (B && B.eDisp && p.precoBanco > 0) {
  const ciclos = bat.ciclos || 6000;
  const eCiclos = B.n * bat.eUtil * 1000 * ciclos * 0.85;
  const eUso = res.sim.tot.desc_bat * 365 * p.anosBat;
  const eVida = Math.min(eCiclos, eUso);
  const dif = p.tarifaPonta > 0 && p.tarifaFora > 0 ? p.tarifaPonta - p.tarifaFora : null;
  if (eVida <= 0) { res.lcosTxt = "No dia de projeto a bateria não descarrega (fica de reserva). Ela não gera economia na conta: o valor dela é ter energia quando a rede cai."; }
  else {
   res.lcos = p.precoBanco / (eVida / 1000);
   res.lcosTxt = `Custo de cada kWh que sai da bateria ≈ R$ ${fmt(res.lcos,2)}: R$ ${fmt(p.precoBanco,0)} ÷ ${fmt(eVida/1000,0)} MWh (${kwh(res.sim.tot.desc_bat)} por dia × 365 × ${p.anosBat} anos${eUso > eCiclos ? ", limitado aos " + ciclos + " ciclos" : ""}). Não inclui inversor, juros nem troca antes do prazo.`;
   if (p.modo === "offgrid") res.lcosTxt += " Compare com o custo de levar a rede até o local ou de um gerador.";
   else if (dif != null) {
    res.lcosTxt += ` Diferença ponta − fora de ponta: R$ ${fmt(dif,2)}/kWh.`;
    res.alertas.push(res.lcos > dif ? {n:"warn", t:`Pela tarifa, a bateria não se paga: cada kWh guardado custa R$ ${fmt(res.lcos,2)} e economiza R$ ${fmt(dif,2)}. Venda como backup (falta de energia), não como economia.`}
     : {n:"ok", t:`Cada kWh guardado custa R$ ${fmt(res.lcos,2)} e a diferença de tarifa é R$ ${fmt(dif,2)}, então o banco tende a se pagar no prazo de ${p.anosBat} anos (sem contar juros).`});
   }
  }
 }
 return res;
}

// ---------------------------------------------------------------- formatação
function fmt(x, d) { if (x == null || !isFinite(x)) return "–"; return x.toLocaleString("pt-BR", {minimumFractionDigits:d, maximumFractionDigits:d}); }
const kwh = wh => fmt(wh / 1000, 2) + " kWh";
const pct = x => fmt(x * 100, 0) + "%";

const API = {REDES, BAT, INV, MOD, TIPOS, PERIODOS, BIBLIO, PADRAO, cargaNorm, perfilCargas, resumoCargas, piorJanela, perfilFV, FORMA, tempModulo, strings,
 simula, caboCC, proxDisj, compatBat, batAuto, requisitos, avaliaInversor, escolheInversor, dimensionaBanco, dimensiona, fmt, kwh, pct, SEC, IZ_C, R20F};
if (typeof module !== "undefined" && module.exports) module.exports = API; else G.CB = API;
})(typeof window !== "undefined" ? window : globalThis);
