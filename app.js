'use strict';
if(!window.maplibregl)throw new Error('MapLibre GL JS did not load');
const DAMASCUS={center:[36.3015,33.5135],zoom:15.55,pitch:52,bearing:-22};
const $=id=>document.getElementById(id);
const map=new maplibregl.Map({container:'map',style:'https://tiles.openfreemap.org/styles/liberty',center:[36.29,33.52],zoom:12.1,pitch:34,bearing:-38,maxPitch:85,antialias:true,renderWorldCopies:false,pixelRatio:Math.min(window.devicePixelRatio||1,innerWidth<700?1.5:2),maxTileCacheSize:innerWidth<700?60:120,fadeDuration:120,attributionControl:true});
map.addControl(new maplibregl.NavigationControl({showCompass:false,visualizePitch:true}),'bottom-left');
map.addControl(new maplibregl.ScaleControl({maxWidth:100,unit:'metric'}),'bottom-right');
let timeMode='day',weatherMode='clear',trafficTimer=null,trafficFeatures=[],trafficSourceReady=false,treesReady=false;
const originalLabelFields=new Map(),originalLabelFonts=new Map();
function setArabicMapLabels(enabled){
 (map.getStyle().layers||[]).forEach(layer=>{
  if(layer.type!=='symbol'||!layer.layout||!layer.layout['text-field'])return;
  const field=layer.layout['text-field'];
  if(!originalLabelFields.has(layer.id))originalLabelFields.set(layer.id,field);
  if(layer.layout['text-font']&&!originalLabelFonts.has(layer.id))originalLabelFonts.set(layer.id,layer.layout['text-font']);
  if(enabled){
   const id=layer.id.toLowerCase();
   if(/label|place|poi|road|street|transport|transit|water|settlement|housenumber/.test(id)){
    map.setLayoutProperty(layer.id,'text-field',['coalesce',['get','name:ar'],['get','name_ar'],['get','name'],['get','name:en']]);
    if(layer.layout['text-font'])map.setLayoutProperty(layer.id,'text-font',['Noto Sans Regular']);
   }
  }else if(originalLabelFields.has(layer.id)){
   map.setLayoutProperty(layer.id,'text-field',originalLabelFields.get(layer.id));
   if(originalLabelFonts.has(layer.id))map.setLayoutProperty(layer.id,'text-font',originalLabelFonts.get(layer.id));
  }
 });
}
// أكثر من نقطة خدمة لتقليل فشل تحميل بيانات OpenStreetMap عند ازدحام خادم واحد.
async function requestOverpass(query,timeoutMs=30000){
 const endpoints=[
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter'
 ];
 let lastError;
 for(const endpoint of endpoints){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs);
  try{
   const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:query,signal:controller.signal});
   if(!response.ok)throw new Error(`Overpass HTTP ${response.status}`);
   return await response.json();
  }catch(error){lastError=error;console.warn('Overpass endpoint failed:',endpoint,error)}
  finally{clearTimeout(timer)}
 }
 throw lastError||new Error('No Overpass endpoint available');
}
function toast(s){const e=$('toast');e.textContent=s;e.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>e.classList.remove('show'),3000)}
let destinationMarker=null;
function markDestination(coordinates,label='الموقع المحدد'){
 if(destinationMarker)destinationMarker.remove();
 const el=document.createElement('div');el.className='destination-marker';el.setAttribute('role','img');el.setAttribute('aria-label',label);
 destinationMarker=new maplibregl.Marker({element:el,anchor:'bottom'}).setLngLat(coordinates).addTo(map);
}
function clearDestination(){if(destinationMarker){destinationMarker.remove();destinationMarker=null}}
function findBuildingLayer(){
 const layers=map.getStyle().layers||[];
 return layers.find(l=>l.type==='fill'&&/^(building|buildings)$/i.test(l['source-layer']||''))
  ||layers.find(l=>l.type==='fill'&&/building/i.test(l.id+' '+(l['source-layer']||'')));
}
function buildingHeightExpression(){
 return ['coalesce',['to-number',['get','render_height']],['to-number',['get','height']],['*',['to-number',['coalesce',['get','building:levels'],['get','levels']]],3.2],8];
}
function buildingBaseExpression(){
 return ['coalesce',['to-number',['get','render_min_height']],['to-number',['get','min_height']],['*',['to-number',['get','building:min_level']],3.2],0];
}
// Recolour the base map into a bright miniature-city palette.
function applyAppleStyle(){
 const set=(id,prop,val)=>{try{map.setPaintProperty(id,prop,val)}catch(_){}};
 (map.getStyle().layers||[]).forEach(layer=>{
  const id=layer.id.toLowerCase();
  if(layer.type==='background')set(layer.id,'background-color','#dfecc9');
  else if(id==='natural_earth')set(layer.id,'raster-opacity',0);
  else if(/park|landcover_wood|landcover_grass|cemetery/.test(id)&&layer.type==='fill'){set(layer.id,'fill-color','#8fd07a');set(layer.id,'fill-opacity',.9);set(layer.id,'fill-outline-color','rgba(120,170,100,.35)')}
  else if(id==='landuse_residential')set(layer.id,'fill-color','#f2ead6');
  else if(id==='landuse_hospital')set(layer.id,'fill-color','#fbe3e3');
  else if(id==='landuse_school')set(layer.id,'fill-color','#f6efcf');
  else if(/landuse_pitch|landuse_track/.test(id))set(layer.id,'fill-color','#cdeabd');
  else if(id==='landcover_sand')set(layer.id,'fill-color','#f4e9c8');
  else if(id==='water')set(layer.id,'fill-color','#4fc3d9');
  else if(/waterway/.test(id)&&layer.type==='line')set(layer.id,'line-color','#3fb6cf');
  else if(layer.type==='line'&&/casing/.test(id))set(layer.id,'line-color','#f4eedd');
  else if(layer.type==='line'&&/motorway/.test(id))set(layer.id,'line-color','#4c5158');
  else if(layer.type==='line'&&/trunk_primary/.test(id))set(layer.id,'line-color','#565b63');
  else if(layer.type==='line'&&/secondary_tertiary|_link/.test(id))set(layer.id,'line-color','#646a72');
  else if(layer.type==='line'&&/minor|street|service/.test(id))set(layer.id,'line-color','#757b83');
  else if(layer.type==='line'&&/path|pedestrian/.test(id))set(layer.id,'line-color','#f8f4e7');
  else if(layer.type==='line'&&/rail/.test(id))set(layer.id,'line-color','#c8c8c0');
  else if(id==='building'){set(layer.id,'fill-color','#e8d5b5');set(layer.id,'fill-outline-color','#cbb489')}
  else if(id==='building-3d'){try{map.setLayoutProperty(layer.id,'visibility','none')}catch(_){}}
  else if(/boundary/.test(id))set(layer.id,'line-opacity',.25);
  if(layer.type==='symbol'&&layer.layout&&layer.layout['text-field']){
   set(layer.id,'text-color',/water/.test(id)?'#ffffff':'#ffffff');
   set(layer.id,'text-halo-color','rgba(38,58,48,.62)');set(layer.id,'text-halo-width',1.6);
  }
 });
}
function addBuildings(){
 if(map.getLayer('damascus-3d'))return;
 addWindowPatterns();
 const l=findBuildingLayer();
 if(!l){toast('طبقة المباني غير متاحة حالياً في هذا النطاق');return;}
 const height=buildingHeightExpression();
 // Place 3D extrusions ABOVE the flat building footprints; inserting them
 // underneath the 2D fill layer makes the footprints hide the 3D geometry.
 const firstSymbol=(map.getStyle().layers||[]).find(layer=>layer.type==='symbol');
 const extrusion={id:'damascus-3d',type:'fill-extrusion',source:l.source,'source-layer':l['source-layer'],minzoom:12,filter:['!=',['get','hide_3d'],true],paint:{
  'fill-extrusion-color':buildingColorExpression(),
  'fill-extrusion-height':height,
  'fill-extrusion-base':buildingBaseExpression(),
  'fill-extrusion-opacity':1,'fill-extrusion-vertical-gradient':true,'fill-extrusion-pattern':buildingPatternName()
 }};
 if(firstSymbol)map.addLayer(extrusion,firstSymbol.id);else map.addLayer(extrusion);
 enableBuildingInspection();
}
async function loadTrees(silent=false){
 if(treesReady){['damascus-trees','damascus-parks'].forEach(id=>{if(map.getLayer(id))map.setLayoutProperty(id,'visibility','visible')});return;}
 if(!silent)toast('جارٍ تحميل الحدائق والأشجار من OpenStreetMap…');
 const box='(33.43,36.18,33.60,36.39)',q=`[out:json][timeout:35];(node[natural=tree]${box};way[leisure~"^(park|garden)$"]${box};relation[leisure~"^(park|garden)$"]${box};);out geom;`;
 try{
  const d=await requestOverpass(q,42000),trees=d.elements.filter(x=>x.type==='node'&&Number.isFinite(x.lat)&&Number.isFinite(x.lon)).slice(0,innerWidth<700?650:1400).map(x=>({type:'Feature',geometry:{type:'Point',coordinates:[x.lon,x.lat]},properties:{}}));
  const parks=d.elements.filter(x=>x.type==='way'&&x.tags?.leisure&&x.geometry?.length>3).slice(0,180).map(x=>{let ring=x.geometry.map(p=>[p.lon,p.lat]);if(ring.length&& (ring[0][0]!==ring[ring.length-1][0]||ring[0][1]!==ring[ring.length-1][1]))ring.push(ring[0]);return {type:'Feature',geometry:{type:'Polygon',coordinates:[ring]},properties:{name:x.tags.name||''}}}).filter(f=>f.geometry.coordinates[0].length>3);
  map.addSource('damascus-trees',{type:'geojson',data:{type:'FeatureCollection',features:trees}});
  // A small shaded, layered tree pictogram gives mapped tree locations more depth.
  if(!map.hasImage('damascus-tree-icon')){
   const canvas=document.createElement('canvas');canvas.width=72;canvas.height=88;const c=canvas.getContext('2d');
   c.fillStyle='rgba(70,95,70,.28)';c.beginPath();c.ellipse(40,80,20,6,0,0,Math.PI*2);c.fill();
   c.fillStyle='#8a6844';c.fillRect(33,58,6,20);
   [[36,34,24,'#5f9e57'],[22,44,16,'#6fae63'],[50,44,16,'#548f4e'],[36,24,17,'#7cbb6e'],[29,30,11,'#93cc7f']].forEach(([x,y,r,col])=>{c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=col;c.fill();});
   c.beginPath();c.arc(28,22,7,0,Math.PI*2);c.fillStyle='rgba(255,255,220,.35)';c.fill();
   map.addImage('damascus-tree-icon',c.getImageData(0,0,72,88),{pixelRatio:2});
  }
  map.addLayer({id:'damascus-trees',type:'symbol',source:'damascus-trees',minzoom:12.2,layout:{'icon-image':'damascus-tree-icon','icon-size':['interpolate',['linear'],['zoom'],12,.42,15,.72,17,1.05,18,1.35],'icon-anchor':'bottom','icon-allow-overlap':true,'icon-ignore-placement':true},paint:{'icon-opacity':.96}});
  map.addSource('damascus-parks',{type:'geojson',data:{type:'FeatureCollection',features:parks}});
  map.addLayer({id:'damascus-parks',type:'fill',source:'damascus-parks',paint:{'fill-color':'#7fc96a','fill-opacity':.55,'fill-outline-color':'#8fc473'}});
  treesReady=true;
  const visible=$('trees').checked;
  ['damascus-trees','damascus-parks'].forEach(id=>map.setLayoutProperty(id,'visibility',visible?'visible':'none'));
  if(!silent)toast(`تم تحميل ${trees.length} موقع شجرة و${parks.length} مساحة خضراء مسجّلة.`);
 }catch(err){console.warn(err);if(!silent)toast('تعذّر تحميل بيانات المساحات الخضراء الآن؛ جرّب لاحقاً');$('trees').checked=false;}
}
function addTerrain(){if(!map.getSource('damascus-dem'))map.addSource('damascus-dem',{type:'raster-dem',tiles:['https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png'],tileSize:256,encoding:'terrarium',maxzoom:15,attribution:'Terrain data © AWS Terrain Tiles'});}
function setTerrain(on){if(on){addTerrain();map.setTerrain({source:'damascus-dem',exaggeration:1.35})}else map.setTerrain(null)}
function setHillshade(on){if(on){addTerrain();if(!map.getLayer('damascus-hillshade'))map.addLayer({id:'damascus-hillshade',type:'hillshade',source:'damascus-dem',paint:{'hillshade-exaggeration':.45,'hillshade-shadow-color':'#514a40','hillshade-highlight-color':'#f4e8d1','hillshade-illumination-direction':315}})}else if(map.getLayer('damascus-hillshade'))map.removeLayer('damascus-hillshade')}
const atmos={day:{fog:'#e9f2ec',high:'#cfe6f5',space:'#bcd9ee',stars:0},evening:{fog:'#e8c9b8',high:'#d9b8d0',space:'#a8a4cc',stars:0},night:{fog:'#141d33',high:'#24365c',space:'#070d1d',stars:.4}};
function buildingColorExpression(mode=timeMode){
 // Varied miniature facades: cream, brick, sand, rose and white blocks.
 const palettes={
  day:['#f6ead2','#eec9a8','#e8b48f','#f2ddba','#e5c39a','#f8f1e2'],
  evening:['#f0cf9f','#e2ac7d','#d69a6b','#eac493','#d9ad7c','#f3e2c2'],
  night:['#7e8ea3','#6d7d94','#5d6f86','#8796ab','#66788f','#93a2b5']
 };
 const pick=palettes[mode];
 return ['match',['%',['floor',['*',buildingHeightExpression(),7]],6],0,pick[0],1,pick[1],2,pick[2],3,pick[3],4,pick[4],pick[5]];
}
function addWindowPatterns(){
 [['damascus-windows-day','#8299ad','#93a9bc'],['damascus-windows-lit','#ffd97a','#c9a24d']].forEach(([name,win,win2])=>{
  if(map.hasImage(name))return;
  const c=document.createElement('canvas');c.width=c.height=96;const x=c.getContext('2d');
  x.fillStyle='#ffffff';x.fillRect(0,0,96,96);
  for(let r=0;r<4;r++)for(let col=0;col<4;col++){
   x.fillStyle=(r*4+col)%3===0?win2:win;
   x.beginPath();x.roundRect(7+col*24,8+r*24,11,15,2);x.fill();
  }
  map.addImage(name,x.getImageData(0,0,96,96),{pixelRatio:2});
 });
}
function buildingPatternName(mode=timeMode){return mode==='day'?'damascus-windows-day':'damascus-windows-lit';}
function applyAtmosphere(){
 const s=atmos[timeMode];
 const fog=weatherMode==='fog'
  ?{color:'#d8dfdf','high-color':'#eef0ed','horizon-blend':.92,'space-color':'#cbd2d1','star-intensity':0}
  :{color:s.fog,'high-color':s.high,'horizon-blend':timeMode==='night'?.25:.7,'space-color':s.space,'star-intensity':s.stars};
 try{map.setFog(fog);if(map.getLayer('damascus-3d')){map.setPaintProperty('damascus-3d','fill-extrusion-color',buildingColorExpression(timeMode));try{map.setPaintProperty('damascus-3d','fill-extrusion-pattern',buildingPatternName(timeMode))}catch(_){}}}catch(e){console.warn('Atmosphere:',e)}
}
function setTime(v){timeMode=v;document.body.dataset.time=v;document.querySelectorAll('[data-time]').forEach(b=>b.classList.toggle('active',b.dataset.time===v));applyAtmosphere();
 const dark=v!=='day';
 (map.getStyle().layers||[]).forEach(layer=>{if(layer.type==='symbol'&&layer.layout&&layer.layout['text-field']){
  try{map.setPaintProperty(layer.id,'text-color',dark?'#ffffff':/water/.test(layer.id)?'#3f7fb5':'#3d5147')}catch(_){}
  try{map.setPaintProperty(layer.id,'text-halo-color',dark?'rgba(40,44,70,.75)':'rgba(255,255,255,.92)')}catch(_){}
 }});
 if(map.getLayer('damascus-landmark-labels')){map.setPaintProperty('damascus-landmark-labels','text-color',dark?'#ffffff':'#234033');map.setPaintProperty('damascus-landmark-labels','text-halo-color',dark?'rgba(40,44,70,.8)':'rgba(255,255,255,.95)')}
}
function setWeather(v){weatherMode=v;document.querySelectorAll('[data-weather]').forEach(b=>b.classList.toggle('active',b.dataset.weather===v));$('weather').className=v==='clear'?'':v;applyAtmosphere()}
// The moving vehicle dots below are decorative animation, never live traffic data.
function makeCarIcons(){
 const colors=[['car-red','#e4574d'],['car-blue','#4d8fd1'],['car-white','#f4f4f2'],['car-yellow','#f2c14e'],['car-teal','#3aa79b']];
 colors.forEach(([name,color])=>{
  if(map.hasImage(name))return;
  const canvas=document.createElement('canvas');canvas.width=36;canvas.height=64;const c=canvas.getContext('2d');
  c.fillStyle='rgba(60,70,60,.30)';c.beginPath();c.ellipse(20,34,15,27,0,0,Math.PI*2);c.fill();
  c.fillStyle='#33383c';[[4,12],[27,12],[4,44],[27,44]].forEach(([x,y])=>{c.beginPath();c.roundRect(x,y,6,11,2);c.fill();});
  c.fillStyle=color;c.beginPath();c.roundRect(6,4,24,56,9);c.fill();
  c.fillStyle='rgba(255,255,255,.28)';c.beginPath();c.roundRect(9,7,7,50,4);c.fill();
  c.fillStyle='#bfe0f2';c.beginPath();c.roundRect(10,16,16,12,4);c.fill();
  c.fillStyle='#9fcbe8';c.beginPath();c.roundRect(10,40,16,9,4);c.fill();
  c.fillStyle=color;c.beginPath();c.roundRect(10,29,16,10,3);c.fill();
  c.fillStyle='#fff6cf';c.beginPath();c.arc(12,7,2.4,0,Math.PI*2);c.arc(24,7,2.4,0,Math.PI*2);c.fill();
  map.addImage(name,c.getImageData(0,0,36,64),{pixelRatio:2});
 });
 return colors.map(([name])=>name);
}
async function loadTraffic(silent=false){
 if(trafficSourceReady){if(map.getLayer('traffic-cars'))map.setLayoutProperty('traffic-cars','visibility','visible');startTraffic();return;}
 if(!silent)toast('جارٍ تحميل شبكة الطرق من OpenStreetMap…');
 const[w,so,e,n]=[36.235,33.478,36.355,33.548],q=`[out:json][timeout:25];(way[highway~"^(primary|secondary|tertiary|residential)$"](${so},${w},${n},${e}););out geom;`;
 try{
  const d=await requestOverpass(q,32000);
  trafficFeatures=d.elements.filter(x=>x.geometry&&x.geometry.length>4).slice(0,220).map((road,i)=>({type:'Feature',properties:{i},geometry:{type:'LineString',coordinates:road.geometry.map(p=>[p.lon,p.lat])}}));
  makeCarIcons();
  map.addSource('traffic-cars',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
  map.addLayer({id:'traffic-cars',type:'symbol',source:'traffic-cars',minzoom:13.4,layout:{'icon-image':['get','icon'],'icon-size':['interpolate',['linear'],['zoom'],13.4,.32,15.5,.5,17,.72],'icon-rotate':['get','rotate'],'icon-rotation-alignment':'map','icon-pitch-alignment':'map','icon-allow-overlap':true,'icon-ignore-placement':true},paint:{'icon-opacity':.97}});
  trafficSourceReady=true;
  const visible=$('traffic').checked;
  map.setLayoutProperty('traffic-cars','visibility',visible?'visible':'none');
  if(visible)startTraffic();
 }catch(err){console.warn(err);if(!silent)toast('تعذّر تحميل الطرق الآن؛ جرّب لاحقاً');$('traffic').checked=false;}
}
function startTraffic(){
 if(trafficTimer)clearInterval(trafficTimer);
 if(document.hidden||!trafficSourceReady||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const icons=['car-red','car-blue','car-white','car-yellow','car-teal'];let t=0;
 const step=()=>{
  if(document.hidden||!map.getSource('traffic-cars'))return;
  t+=.0045;const cars=[];
  trafficFeatures.slice(0,innerWidth<700?30:55).forEach((f,i)=>{
   const c=f.geometry.coordinates;if(c.length<2)return;
   const p=((t*(.55+(i%7)*.09)+i*.137)%1)*(c.length-1),k=Math.min(Math.floor(p),c.length-2),a=p-k,A=c[k],B=c[k+1];
   const lon=A[0]+(B[0]-A[0])*a,lat=A[1]+(B[1]-A[1])*a;
   const rotate=Math.atan2((B[0]-A[0])*Math.cos(lat*Math.PI/180),B[1]-A[1])*180/Math.PI;
   cars.push({type:'Feature',geometry:{type:'Point',coordinates:[lon,lat]},properties:{icon:icons[i%icons.length],rotate}});
  });
  map.getSource('traffic-cars').setData({type:'FeatureCollection',features:cars});
 };
 step();trafficTimer=setInterval(step,innerWidth<700?110:70);
}
let waterTimer=null;
function setWaterMotion(on){
 const layers=(map.getStyle().layers||[]).filter(l=>/waterway/.test(l.id)&&l.type==='line');
 if(waterTimer){clearInterval(waterTimer);waterTimer=null;}
 if(!on){layers.forEach(l=>{try{map.setPaintProperty(l.id,'line-dasharray',[10,0])}catch(_){}});return;}
 const frames=[[2.2,1.6],[1.6,2.2],[1,2.8],[.5,3.3],[1,2.8],[1.6,2.2]];let i=0;
 const tick=()=>{if(document.hidden)return;const f=frames[i++%frames.length];layers.forEach(l=>{try{map.setPaintProperty(l.id,'line-dasharray',f)}catch(_){}});};
 tick();waterTimer=setInterval(tick,420);
}

// مبنى قابل للاستكشاف: تحديد الكتلة ثلاثية الأبعاد وإظهار بياناتها المتاحة.
function clearSelectedBuilding(){
 if(map.getLayer('damascus-selected-building'))map.removeLayer('damascus-selected-building');
 if(map.getSource('damascus-selected-building'))map.removeSource('damascus-selected-building');
}
function firstText(props,keys){
 for(const key of keys){const value=props?.[key];if(value!==undefined&&value!==null&&String(value).trim()!=='')return String(value).trim();}
 return '';
}
function showBuildingDetails(feature,lngLat){
 const props=feature.properties||{};
 const title=firstText(props,['name:ar','name_ar','name','addr:housename'])||'مبنى في دمشق';
 const rawHeight=Number(props.render_height??props.height);
 const rawLevels=props['building:levels']??props.levels;
 const levels=Number(rawLevels);
 const hasHeight=Number.isFinite(rawHeight)&&rawHeight>0;
 const hasLevels=Number.isFinite(levels)&&levels>0;
 const estimatedHeight=hasLevels?levels*3.2:8;
 const displayHeight=hasHeight?rawHeight:estimatedHeight;
 const height=hasHeight?`${Math.round(rawHeight)} متر (مسجّل)`:(hasLevels?`نحو ${Math.round(estimatedHeight)} متر (${levels} طوابق تقديرياً)`:'نحو 8 أمتار (قيمة افتراضية لعرض المجسم)');
 const rawBase=Number(props.render_min_height??props.min_height);
 const minLevel=Number(props['building:min_level']);
 const base=Number.isFinite(rawBase)&&rawBase>=0?rawBase:(Number.isFinite(minLevel)&&minLevel>0?minLevel*3.2:0);
 const rawKind=firstText(props,['building:use','building','type']);
 const kindLabels={apartments:'سكني — شقق',residential:'سكني',house:'منزل',detached:'منزل مستقل',commercial:'تجاري',retail:'محال تجارية',office:'مكاتب',industrial:'صناعي',school:'مدرسة',university:'جامعة',hospital:'مشفى',church:'كنيسة',mosque:'مسجد',hotel:'فندق',warehouse:'مستودع',civic:'مبنى خدمي'};
 const kind=kindLabels[rawKind]||rawKind;
 const street=firstText(props,['addr:street','addr:place']);
 const floors=hasLevels?`${levels} طوابق (مسجّل)`:'';
 clearSelectedBuilding();
 if(feature.geometry&&feature.geometry.type&&map.getSource('damascus-selected-building')===undefined){
  try{
   map.addSource('damascus-selected-building',{type:'geojson',data:{type:'FeatureCollection',features:[{type:'Feature',geometry:feature.geometry,properties:{height:displayHeight,base}}]}});
   map.addLayer({id:'damascus-selected-building',type:'fill-extrusion',source:'damascus-selected-building',paint:{'fill-extrusion-color':'#e5bd78','fill-extrusion-height':['get','height'],'fill-extrusion-base':['get','base'],'fill-extrusion-opacity':.96,'fill-extrusion-vertical-gradient':true}});
  }catch(err){console.warn('Building highlight:',err);}
 }
 const root=document.createElement('div');root.className='building-card';root.dir='rtl';
 const heading=document.createElement('strong');heading.className='building-card-title';heading.textContent=title;root.appendChild(heading);
 const rows=[['الارتفاع',height],...(floors?[['عدد الطوابق',floors]]:[]),...(kind?[['التصنيف',kind]]:[]),...(street?[['الشارع',street]]:[])];
 rows.forEach(([label,value])=>{const row=document.createElement('div');row.className='building-card-row';const k=document.createElement('span');k.textContent=label;const v=document.createElement('b');v.textContent=value;row.append(k,v);root.appendChild(row)});
 const note=document.createElement('small');note.textContent='التفاصيل المعروضة تعتمد على البيانات المتاحة لهذا المبنى، وقد تكون بعض القيم تقديرية أو غير مسجلة.';root.appendChild(note);
 const popup=new maplibregl.Popup({closeButton:true,closeOnClick:true,offset:14,maxWidth:'280px'});
 popup.on('close',clearSelectedBuilding);
 popup.setLngLat(lngLat).setDOMContent(root).addTo(map);
}
function enableBuildingInspection(){
 if(!map.getLayer('damascus-3d'))return;
 map.on('click','damascus-3d',event=>{const feature=event.features?.[0];if(!feature)return;showBuildingDetails(feature,event.lngLat)});
 map.on('mouseenter','damascus-3d',()=>{map.getCanvas().style.cursor='pointer'});
 map.on('mouseleave','damascus-3d',()=>{map.getCanvas().style.cursor=''});
}

map.on('load',()=>{
 applyAppleStyle();setArabicMapLabels(true);addBuildings();addLandmarks();setLandmarkModels(true);setTime('evening');
 loadTrees(true);loadTraffic(true);setWaterMotion(true);
 restorePreferences();
 document.getElementById('loader')?.classList.add('done');
 map.flyTo({...DAMASCUS,duration:3400,essential:true});
 toast('دمشق المصغّرة جاهزة — اسحب ودوّر وقرّب');
});map.on('error',e=>{if(e.error)console.warn('Map:',e.error.message)});
// Keep the WebGL canvas in sync with mobile browser chrome and orientation changes.
let mapResizeFrame=0;
function resizeMapCanvas(){cancelAnimationFrame(mapResizeFrame);mapResizeFrame=requestAnimationFrame(()=>map.resize());}
window.addEventListener('resize',resizeMapCanvas,{passive:true});
window.addEventListener('orientationchange',()=>setTimeout(resizeMapCanvas,180),{passive:true});
if(window.visualViewport)window.visualViewport.addEventListener('resize',resizeMapCanvas,{passive:true});
document.addEventListener('keydown',event=>{
 if(event.key==='Escape'){
  if(measuring)setMeasuring(false);
  document.querySelectorAll('.maplibregl-popup-close-button').forEach(button=>button.click());
  if(!$('panel').classList.contains('closed')&&window.innerWidth<650){$('panel').classList.add('closed');$('menu-toggle').setAttribute('aria-expanded','false');savePreferences();}
 }
 if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){
  event.preventDefault();$('search-input').focus();
 }
});
document.querySelectorAll('[data-time]').forEach(b=>b.addEventListener('click',()=>setTime(b.dataset.time)));document.querySelectorAll('[data-weather]').forEach(b=>b.addEventListener('click',()=>setWeather(b.dataset.weather)));
$('menu-toggle').onclick=()=>{const closed=$('panel').classList.toggle('closed');$('menu-toggle').setAttribute('aria-expanded',String(!closed));};$('close-panel').onclick=()=>{$('panel').classList.add('closed');$('menu-toggle').setAttribute('aria-expanded','false');};$('zoom-in').onclick=()=>map.zoomIn();$('zoom-out').onclick=()=>map.zoomOut();$('north').onclick=()=>map.easeTo({bearing:0,duration:700});$('locate').onclick=()=>{clearDestination();document.querySelectorAll('[data-place],[data-neighborhood]').forEach(b=>b.classList.remove('active'));map.flyTo({...DAMASCUS,duration:1500});toast('العودة إلى المشهد العام لدمشق')};
$('buildings').onchange=e=>{if(map.getLayer('damascus-3d'))map.setLayoutProperty('damascus-3d','visibility',e.target.checked?'visible':'none');else if(e.target.checked)addBuildings()};$('labels').onchange=e=>(map.getStyle().layers||[]).filter(l=>l.type==='symbol'&&!/^damascus-/.test(l.id)).forEach(l=>{try{map.setLayoutProperty(l.id,'visibility',e.target.checked?'visible':'none')}catch(_){}});$('arabic-labels').onchange=e=>{setArabicMapLabels(e.target.checked);toast(e.target.checked?'تم تفضيل الأسماء العربية عند توفرها':'تمت استعادة تسميات الخريطة الأصلية')};$('trees').onchange=e=>{if(e.target.checked)loadTrees();else ['damascus-trees','damascus-parks'].forEach(id=>{if(map.getLayer(id))map.setLayoutProperty(id,'visibility','none')})};$('landmarks').onchange=e=>['damascus-landmark-points','damascus-landmark-labels'].forEach(id=>{if(map.getLayer(id))map.setLayoutProperty(id,'visibility',e.target.checked?'visible':'none')});$('landmark-models').onchange=e=>{setLandmarkModels(e.target.checked);toast(e.target.checked?'تم إظهار المجسمات الإرشادية ثلاثية الأبعاد':'تم إخفاء المجسمات ثلاثية الأبعاد')};$('terrain').onchange=e=>{setTerrain(e.target.checked);toast(e.target.checked?'تم تفعيل تضاريس الارتفاعات':'تم إيقاف التضاريس')};$('hillshade').onchange=e=>setHillshade(e.target.checked);$('traffic').onchange=e=>{if(e.target.checked)loadTraffic();else{clearInterval(trafficTimer);trafficTimer=null;if(map.getLayer('traffic-cars'))map.setLayoutProperty('traffic-cars','visibility','none')}};
$('birds-toggle').onchange=e=>{$('birds').style.display=e.target.checked?'':'none'};
$('clouds-toggle').onchange=e=>{document.querySelector('.cloud-layer').style.display=e.target.checked?'':'none'};
$('water-toggle').onchange=e=>setWaterMotion(e.target.checked);
if(innerWidth<650&&!localStorage.getItem('damascus3d.preferences.v2')){$('panel').classList.add('closed');$('menu-toggle').setAttribute('aria-expanded','false')}
// أداة قياس مسافة مباشرة بين نقطتين يختارهما المستخدم على الخريطة.
let measuring=false,measurePoints=[],measureMarkers=[];
function distanceMeters(a,b){
 const rad=value=>value*Math.PI/180,R=6371008.8;
 const dLat=rad(b[1]-a[1]),dLon=rad(b[0]-a[0]),lat1=rad(a[1]),lat2=rad(b[1]);
 const h=Math.sin(dLat/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin(dLon/2)**2;
 return 2*R*Math.asin(Math.min(1,Math.sqrt(h)));
}
function formatDistance(m){return m>=1000?`${(m/1000).toFixed(2)} كم`:`${Math.round(m)} متر`}
function clearMeasurement(){
 measureMarkers.forEach(marker=>marker.remove());measureMarkers=[];measurePoints=[];
 if(map.getLayer('damascus-measure-line'))map.removeLayer('damascus-measure-line');
 if(map.getSource('damascus-measure-line'))map.removeSource('damascus-measure-line');
}
function setMeasuring(active){
 measuring=Boolean(active);$('measure').classList.toggle('active',measuring);$('measure').setAttribute('aria-pressed',String(measuring));
 map.getCanvas().style.cursor=measuring?'crosshair':'';
 if(measuring){clearMeasurement();toast('اختر نقطة البداية ثم نقطة النهاية على الخريطة');}
 else{clearMeasurement();toast('تم إيقاف قياس المسافة');}
}
map.on('click',event=>{
 if(!measuring)return;
 const point=[event.lngLat.lng,event.lngLat.lat];measurePoints.push(point);
 const markerElement=document.createElement('div');markerElement.className='measure-marker';markerElement.textContent=measurePoints.length===1?'١':'٢';markerElement.setAttribute('aria-hidden','true');
 measureMarkers.push(new maplibregl.Marker({element:markerElement,anchor:'center'}).setLngLat(point).addTo(map));
 if(measurePoints.length===1){toast('تم تحديد نقطة البداية؛ اختر نقطة النهاية');return;}
 const line={type:'Feature',geometry:{type:'LineString',coordinates:measurePoints},properties:{}};
 map.addSource('damascus-measure-line',{type:'geojson',data:line});
 map.addLayer({id:'damascus-measure-line',type:'line',source:'damascus-measure-line',paint:{'line-color':'#f0c879','line-width':3,'line-dasharray':[2,1],'line-opacity':.95}});
 const distance=formatDistance(distanceMeters(measurePoints[0],measurePoints[1]));
 toast(`المسافة المستقيمة بين النقطتين: ${distance}`);
 measuring=false;$('measure').classList.remove('active');$('measure').setAttribute('aria-pressed','false');map.getCanvas().style.cursor='';
});
$('measure').addEventListener('click',()=>setMeasuring(!measuring));

const places={
 umayyad:{name:'الجامع الأموي',center:[36.3067,33.5115],zoom:17.5,pitch:68,bearing:-24},
 hamidiyah:{name:'سوق الحميدية',center:[36.3052,33.5102],zoom:17.2,pitch:65,bearing:-18},
 marjeh:{name:'ساحة المرجة',center:[36.2993,33.5132],zoom:16.8,pitch:58,bearing:8},
 babtouma:{name:'باب توما',center:[36.3157,33.5138],zoom:16.8,pitch:66,bearing:22},
 qasioun:{name:'جبل قاسيون',center:[36.2765,33.5355],zoom:14.8,pitch:58,bearing:0},
 oldcity:{name:'المدينة القديمة',center:[36.3090,33.5105],zoom:15.8,pitch:65,bearing:-25},
 citadel:{name:'قلعة دمشق',center:[36.3048,33.5121],zoom:17.1,pitch:68,bearing:-24},
 hejaz:{name:'محطة الحجاز',center:[36.2990,33.5130],zoom:17.1,pitch:66,bearing:12},
 museum:{name:'المتحف الوطني',center:[36.2889,33.5134],zoom:16.8,pitch:62,bearing:-8}
};
document.querySelectorAll('[data-place]').forEach(b=>b.addEventListener('click',()=>{const p=places[b.dataset.place];if(!p)return;document.querySelectorAll('[data-place]').forEach(x=>x.classList.toggle('active',x===b));markDestination(p.center,p.name);map.flyTo({...p,duration:1800});toast(`الانتقال إلى ${p.name}`);if(innerWidth<650){$('panel').classList.add('closed');$('menu-toggle').setAttribute('aria-expanded','false')}}));
// Resolve neighborhood centers from OSM geocoding instead of hard-coding guessed coordinates.
const neighborhoodCache=new Map();
async function fetchWithTimeout(url,options={},timeoutMs=11000){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs);
 try{return await fetch(url,{...options,signal:controller.signal})}
 finally{clearTimeout(timer)}
}
async function goToNeighborhood(name,button){
 const old=button.textContent;button.disabled=true;button.setAttribute('aria-busy','true');button.textContent='جارٍ البحث…';
 try{
  let hit=neighborhoodCache.get(name);
  if(!hit){
   const params=new URLSearchParams({format:'jsonv2',limit:'5',bounded:'1',viewbox:'36.18,33.60,36.39,33.43',q:name+', Damascus, Syria'});
   const response=await fetchWithTimeout('https://nominatim.openstreetmap.org/search?'+params.toString(),{headers:{'Accept-Language':'ar'}},11000);
   if(!response.ok)throw new Error('Geocoding unavailable');
   const results=await response.json();
   hit=results.find(x=>{const lat=Number(x.lat),lon=Number(x.lon);return Number.isFinite(lat)&&Number.isFinite(lon)&&lat>=33.43&&lat<=33.60&&lon>=36.18&&lon<=36.39;});
   if(!hit){toast('لم نعثر على موقع موثوق لهذا الحي ضمن حدود دمشق');return;}
   neighborhoodCache.set(name,hit);
  }
  const coordinates=[Number(hit.lon),Number(hit.lat)];
  markDestination(coordinates,'حي '+name);
  map.flyTo({center:coordinates,zoom:15.8,pitch:64,bearing:-18,duration:1600});
  toast('الانتقال إلى حي '+name);
  if(innerWidth<650){$('panel').classList.add('closed');$('menu-toggle').setAttribute('aria-expanded','false')};
 }catch(error){console.warn('Neighborhood search:',error);toast('تعذّر تحديد الحي حالياً؛ جرّب مرة أخرى');}
 finally{button.disabled=false;button.removeAttribute('aria-busy');button.textContent=old;}
}
document.querySelectorAll('[data-neighborhood]').forEach(button=>button.addEventListener('click',()=>goToNeighborhood(button.dataset.neighborhood,button)));
const landmarkFeatures=[
 ['الجامع الأموي',36.3067,33.5115,'من أبرز معالم دمشق التاريخية في قلب المدينة القديمة.'],
 ['قلعة دمشق',36.3048,33.5121,'قلعة تاريخية تقع عند الطرف الشمالي الغربي من المدينة القديمة.'],
 ['سوق الحميدية',36.3052,33.5102,'من أشهر أسواق دمشق التقليدية.'],
 ['محطة الحجاز',36.2990,33.5130,'مبنى تاريخي مرتبط بتاريخ سكة حديد الحجاز.'],
 ['ساحة المرجة',36.2993,33.5132,'ساحة مركزية معروفة في دمشق.'],
 ['باب توما',36.3157,33.5138,'أحد أبواب دمشق القديمة واسم حي تاريخي.'],
 ['جبل قاسيون',36.2765,33.5355,'إطلالة مرتفعة على مدينة دمشق.'],
 ['متحف دمشق الوطني',36.2889,33.5134,'يضم مجموعات أثرية من تاريخ سورية.'],
 ['الجامعة السورية القديمة',36.2920,33.5145,'من المواقع التعليمية التاريخية في العاصمة.']
];
const placesByLandmark={
 'الجامع الأموي':places.umayyad,
 'قلعة دمشق':places.citadel,
 'سوق الحميدية':places.hamidiyah,
 'محطة الحجاز':places.hejaz,
 'ساحة المرجة':places.marjeh,
 'باب توما':places.babtouma,
 'جبل قاسيون':places.qasioun,
 'متحف دمشق الوطني':places.museum
};
// مجسمات إرشادية مبسطة للمعالم: أشكال ثلاثية الأبعاد مولّدة برمجياً وليست مسحاً معمارياً.
let landmarkModelsLayer=null;
function makeLandmarkModelsLayer(){
 if(landmarkModelsLayer)return landmarkModelsLayer;
 landmarkModelsLayer={
  id:'damascus-landmark-models-3d',type:'custom',renderingMode:'3d',
  onAdd(map,gl){
   const THREE=window.THREE;
   this.map=map;
   this.camera=new THREE.Camera();this.scene=new THREE.Scene();
   this.renderer=new THREE.WebGLRenderer({canvas:map.getCanvas(),context:gl,antialias:true});
   this.renderer.autoClear=false;
   this.scene.add(new THREE.AmbientLight(0xffffff,1.45));
   const sun=new THREE.DirectionalLight(0xffe5bd,2.0);sun.position.set(-120,180,220);this.scene.add(sun);
   this.models=[];
   const mat=(color,roughness=.82)=>new THREE.MeshStandardMaterial({color,roughness,metalness:.02});
   const stone=mat('#c8b99e'),lightStone=mat('#e0d2b8'),darkStone=mat('#a7977d'),roof=mat('#9d8d75'),gold=mat('#c6a568'),glass=mat('#536b70');
   const addBox=(g,w,h,d,x,y,z,m)=>{const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y,z);g.add(o);return o};
   const addCylinder=(g,r1,r2,h,x,y,z,m,n=12)=>{const o=new THREE.Mesh(new THREE.CylinderGeometry(r1,r2,h,n),m);o.position.set(x,y,z);g.add(o);return o};
   const addSphere=(g,r,x,y,z,m)=>{const o=new THREE.Mesh(new THREE.SphereGeometry(r,16,10,0,Math.PI*2,0,Math.PI/2),m);o.position.set(x,y,z);g.add(o);return o};
   const addModel=(name,lon,lat,width,depth,build)=>{
    const c=maplibregl.MercatorCoordinate.fromLngLat({lng:lon,lat:lat},0),unit=c.meterInMercatorCoordinateUnits();
    const root=new THREE.Group();root.position.set(c.x,c.y,c.z);root.rotation.x=Math.PI/2;root.scale.set(unit,unit,unit);root.userData.name=name;
    const g=new THREE.Group();root.add(g);build(g);this.scene.add(root);this.models.push({root,width,depth,name});
   };
   // الجامع الأموي: صحن ومصلى وقبة ومآذن أسطوانية مبسطة.
   addModel('الجامع الأموي',36.3067,33.5115,104,76,g=>{
    addBox(g,104,3,76,0,1.5,0,stone);addBox(g,60,15,34,-10,10,-12,lightStone);addBox(g,24,12,22,29,8,-8,darkStone);
    addBox(g,40,2,27,-10,18,-12,roof);
    addCylinder(g,9,9,2,-10,19,-12,gold,20);addSphere(g,8,-10,20,-12,gold);
    [[-40,-25],[40,-25],[-40,25],[40,25]].forEach(([x,z],i)=>{addBox(g,7,23,7,x,13,z,lightStone);addCylinder(g,3.2,2.5,14,x,31,z,gold);addCylinder(g,2,1.3,7,x,41,z,lightStone);addSphere(g,2.2,x,45,z,gold)});
    addBox(g,5,28,5,8,15,24,lightStone);addCylinder(g,2.4,1.8,14,8,36,24,gold);addSphere(g,2,8,44,24,gold);
    // أروقة الصحن: أعمدة متكررة وعوارض حجرية لإظهار مقياس الفناء.
    for(let x=-27;x<=27;x+=9){addCylinder(g,1.15,1.35,12,x,8,23,lightStone,10);addCylinder(g,1.15,1.35,12,x,8,-27,lightStone,10);}
    addBox(g,58,2,4,0,15,23,roof);addBox(g,58,2,4,0,15,-27,roof);
    for(let z=-16;z<=12;z+=9){addCylinder(g,1.1,1.3,11,-38,7,z,lightStone,10);addCylinder(g,1.1,1.3,11,38,7,z,lightStone,10);}
   });
   // قلعة دمشق: سور مستطيل وأبراج زاوية بارزة.
   addModel('قلعة دمشق',36.3048,33.5121,118,92,g=>{
    addBox(g,118,5,92,0,2.5,0,darkStone);addBox(g,112,21,8,0,13,-42,stone);addBox(g,112,21,8,0,13,42,stone);addBox(g,8,21,76,-55,13,0,stone);addBox(g,8,21,76,55,13,0,stone);
    [[-55,-42],[55,-42],[-55,42],[55,42]].forEach(([x,z])=>{addCylinder(g,9,10,31,x,18,z,lightStone,8);addCylinder(g,10,8,4,x,35,z,roof,8)});
    addBox(g,24,25,28,0,14,0,lightStone);addBox(g,30,3,34,0,28,0,roof);
    for(let x=-42;x<=42;x+=14){addBox(g,4,5,3,x,26,-42,lightStone);addBox(g,4,5,3,x,26,42,lightStone)}
    // فتحات دفاعية داكنة على الواجهات الخارجية.
    for(let x=-42;x<=42;x+=14){addBox(g,3,7,.8,x,12,-37,glass);addBox(g,3,7,.8,x,12,37,glass);}
    for(let z=-28;z<=28;z+=14){addBox(g,.8,7,3,-50,12,z,glass);addBox(g,.8,7,3,50,12,z,glass);}
   });
   // محطة الحجاز: كتلة المحطة بواجهة متناظرة وسقف جملوني وأقواس مبسطة.
   addModel('محطة الحجاز',36.2990,33.5130,82,48,g=>{
    addBox(g,82,19,48,0,9.5,0,lightStone);addBox(g,30,26,48,0,13,0,stone);
    const roofMesh=new THREE.Mesh(new THREE.ConeGeometry(30,13,4),roof);roofMesh.rotation.y=Math.PI/4;roofMesh.position.set(0,29,0);roofMesh.scale.set(1.4,1,1);g.add(roofMesh);
    addBox(g,5,31,5,-31,15,-18,darkStone);addBox(g,5,31,5,31,15,-18,darkStone);
    for(let x=-30;x<=30;x+=15){addBox(g,7,10,1.8,x,8,-24,glass);addBox(g,7,10,1.8,x,8,24,glass)}
    addBox(g,18,2,2,0,20,-25,gold);addBox(g,18,2,2,0,20,25,gold);
    // تقسيمات الواجهة وإطارات النوافذ لإبراز طابع مبنى المحطة التاريخي.
    for(let x=-30;x<=30;x+=15){addBox(g,8,1.2,2.4,x,2.5,-25,roof);addBox(g,8,1.2,2.4,x,14,-25,roof);addBox(g,8,1.2,2.4,x,2.5,25,roof);addBox(g,8,1.2,2.4,x,14,25,roof);}
    addBox(g,3,18,2,0,10,-25,gold);addBox(g,3,18,2,0,10,25,gold);
   });
   // قاسيون: كتلة تضاريسية إرشادية منخفضة التفاصيل؛ الارتفاع الحقيقي يبقى من طبقة DEM.
   addModel('جبل قاسيون',36.2765,33.5355,1250,650,g=>{
    const verts=[],indices=[],colors=[];const nx=18,nz=10;
    for(let iz=0;iz<=nz;iz++){for(let ix=0;ix<=nx;ix++){const x=(ix/nx-.5)*1250,z=(iz/nz-.5)*650;const ridge=Math.max(0,1-Math.abs(ix/nx-.53)*1.9);const side=Math.max(0,1-Math.abs(iz/nz-.48)*1.75);const peak=230*ridge*side;const wav=18*Math.sin(ix*.72)*Math.cos(iz*.61);verts.push(x,Math.max(8,peak+wav),z);const shade=.72+.22*(ix/nx);colors.push(.48*shade,.43*shade,.34*shade);}}
    for(let iz=0;iz<nz;iz++)for(let ix=0;ix<nx;ix++){const a=iz*(nx+1)+ix,b=a+1,c=a+nx+1,d=c+1;indices.push(a,c,b,b,c,d);}
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geo.setIndex(indices);geo.computeVertexNormals();const mountain=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,metalness:0,side:THREE.DoubleSide}));mountain.position.y=-4;g.add(mountain);
   });
  },
  onRemove(){
   if(this.scene)this.scene.traverse(object=>{
    if(object.geometry)object.geometry.dispose();
    if(object.material){const materials=Array.isArray(object.material)?object.material:[object.material];materials.forEach(material=>material.dispose());}
   });
   if(this.renderer){this.renderer.dispose();this.renderer=null;}
   this.scene=null;this.camera=null;this.map=null;
  },
  // MapLibre GL JS 5 passes a render-input object, not the legacy matrix argument.
  render(gl,args){
   if(!this.renderer||!this.camera||!this.scene)return;
   const matrix=args?.defaultProjectionData?.mainMatrix||args?.modelViewProjectionMatrix;
   if(!matrix)return;
   this.camera.projectionMatrix.fromArray(matrix);
   this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
   this.renderer.resetState();
   this.renderer.render(this.scene,this.camera);
   this.renderer.resetState();
  }
 };
 return landmarkModelsLayer;
}
function setLandmarkModels(visible){
 if(visible){
  if(!window.THREE){toast('تعذّر تحميل مكتبة المجسمات ثلاثية الأبعاد؛ تحقق من الاتصال بالإنترنت');$('landmark-models').checked=false;return;}
  if(!map.getLayer('damascus-landmark-models-3d')){
   try{map.addLayer(makeLandmarkModelsLayer());}
   catch(error){console.warn('Landmark models:',error);toast('تعذّر تشغيل المجسمات ثلاثية الأبعاد على هذا الجهاز');$('landmark-models').checked=false;}
  }
 }else if(map.getLayer('damascus-landmark-models-3d'))map.removeLayer('damascus-landmark-models-3d');
}

function addLandmarks(){
 if(map.getSource('damascus-landmarks'))return;
 const features=landmarkFeatures.filter(x=>Number.isFinite(x[1])).map(x=>({type:'Feature',geometry:{type:'Point',coordinates:[x[1],x[2]]},properties:{name:x[0],description:x[3]}}));
 map.addSource('damascus-landmarks',{type:'geojson',data:{type:'FeatureCollection',features}});
 map.addLayer({id:'damascus-landmark-points',type:'circle',source:'damascus-landmarks',paint:{'circle-radius':['interpolate',['linear'],['zoom'],11,3,16,6],'circle-color':'#d5b477','circle-stroke-color':'#27251f','circle-stroke-width':1.5}});
 map.addLayer({id:'damascus-landmark-labels',type:'symbol',source:'damascus-landmarks',minzoom:13.2,layout:{'text-field':['get','name'],'text-font':['Noto Sans Arabic UI Regular','Noto Sans Regular'], 'text-size':['interpolate',['linear'],['zoom'],13,12,17,15],'text-offset':[0,1.15],'text-anchor':'top','text-allow-overlap':false},paint:{'text-color':'#ffffff','text-halo-color':'rgba(40,44,70,.8)','text-halo-width':2}});
 map.on('click','damascus-landmark-points',e=>{const f=e.features&&e.features[0];if(!f)return;const p=placesByLandmark[f.properties.name];if(p){markDestination(p.center,p.name);document.querySelectorAll('[data-place]').forEach(b=>b.classList.toggle('active',b.dataset.place&&places[b.dataset.place]===p));map.flyTo({...p,duration:1450});}const box=document.createElement('div');box.dir='rtl';box.className='landmark-popup';const title=document.createElement('strong');title.textContent=f.properties.name;const desc=document.createElement('p');desc.textContent=f.properties.description;box.append(title,desc);new maplibregl.Popup({closeButton:true,offset:12,maxWidth:'260px'}).setLngLat(f.geometry.coordinates).setDOMContent(box).addTo(map)});
 map.on('mouseenter','damascus-landmark-points',()=>map.getCanvas().style.cursor='pointer');map.on('mouseleave','damascus-landmark-points',()=>map.getCanvas().style.cursor='');
}
const cameraModes={top:{pitch:0,bearing:0,zoom:14.6},iso:{pitch:57,bearing:-22,zoom:15.35},street:{pitch:70,bearing:-22,zoom:16.4}};
document.querySelectorAll('[data-camera]').forEach(b=>b.addEventListener('click',()=>{const c=cameraModes[b.dataset.camera];if(!c)return;document.querySelectorAll('[data-camera]').forEach(x=>x.classList.toggle('active',x===b));map.easeTo({...c,duration:1100})}));
$('search-form').addEventListener('submit',async e=>{
 e.preventDefault();
 const input=$('search-input'),button=e.currentTarget.querySelector('button'),q=input.value.trim();
 if(!q)return;
 const oldLabel=button.textContent;button.disabled=true;button.textContent='…';input.setAttribute('aria-busy','true');
 try{
  const params=new URLSearchParams({format:'jsonv2',limit:'6',bounded:'1',viewbox:'36.18,33.60,36.39,33.43',q:q+', Damascus, Syria'});
  const response=await fetchWithTimeout('https://nominatim.openstreetmap.org/search?'+params.toString(),{headers:{'Accept-Language':'ar'}},12000);
  if(!response.ok)throw new Error('Search unavailable');
  const results=await response.json();
  const hit=results.find(x=>{const lat=Number(x.lat),lon=Number(x.lon);return Number.isFinite(lat)&&Number.isFinite(lon)&&lat>=33.43&&lat<=33.60&&lon>=36.18&&lon<=36.39;});
  if(!hit){toast('لم نعثر على هذا المكان ضمن نطاق دمشق');return;}
  const coordinates=[Number(hit.lon),Number(hit.lat)];
  markDestination(coordinates,hit.name||q);
  map.flyTo({center:coordinates,zoom:16.5,pitch:65,bearing:-18,duration:1600});
  toast('تم العثور على: '+(hit.name||hit.display_name?.split(',')[0]||q));
 }catch(error){console.warn('Place search:',error);toast(error.name==='AbortError'?'انتهت مهلة البحث؛ حاول مجدداً':'البحث غير متاح حالياً')}
 finally{button.disabled=false;button.textContent=oldLabel;input.removeAttribute('aria-busy')}
});


// حفظ اختيارات الزائر محلياً على جهازه لاستعادة إعدادات المشهد عند العودة.
const PREF_KEY='damascus3d.preferences.v2';
function savePreferences(){
 try{
  const checked=id=>Boolean($(id)?.checked);
  const active=(selector)=>document.querySelector(selector+'.active')?.dataset?.[selector.includes('time')?'time':selector.includes('weather')?'weather':'camera']||null;
  const data={
   switches:{buildings:checked('buildings'),labels:checked('labels'),'arabic-labels':checked('arabic-labels'),trees:checked('trees'),landmarks:checked('landmarks'),'landmark-models':checked('landmark-models'),terrain:checked('terrain'),hillshade:checked('hillshade'),traffic:checked('traffic'),'birds-toggle':checked('birds-toggle'),'clouds-toggle':checked('clouds-toggle'),'water-toggle':checked('water-toggle')},
   time:document.querySelector('[data-time].active')?.dataset.time||'day',
   weather:document.querySelector('[data-weather].active')?.dataset.weather||'clear',
   camera:document.querySelector('[data-camera].active')?.dataset.camera||'iso',
   panelClosed:$('panel').classList.contains('closed')
  };
  localStorage.setItem(PREF_KEY,JSON.stringify(data));
 }catch(error){console.warn('Preferences could not be saved:',error)}
}
function restorePreferences(){
 try{
  const raw=localStorage.getItem(PREF_KEY);if(!raw)return;
  const data=JSON.parse(raw);if(!data||typeof data!=='object')return;
  Object.entries(data.switches||{}).forEach(([id,value])=>{
   const el=$(id);if(!el||typeof value!=='boolean')return;
   el.checked=value;el.dispatchEvent(new Event('change',{bubbles:true}));
  });
  if(['day','evening','night'].includes(data.time))document.querySelector(`[data-time="${data.time}"]`)?.click();
  if(['clear','rain','snow','fog'].includes(data.weather))document.querySelector(`[data-weather="${data.weather}"]`)?.click();
  if(['top','iso','street'].includes(data.camera))document.querySelector(`[data-camera="${data.camera}"]`)?.click();
  if(data.panelClosed){$('panel').classList.add('closed');$('menu-toggle').setAttribute('aria-expanded','false')}
 }catch(error){console.warn('Saved preferences were ignored:',error)}
}
function resetPreferences(){
 try{localStorage.removeItem(PREF_KEY)}catch(error){console.warn('Could not clear preferences:',error)}
 const defaults={buildings:true,labels:true,'arabic-labels':true,trees:true,landmarks:true,'landmark-models':true,terrain:false,hillshade:false,traffic:true,'birds-toggle':true,'clouds-toggle':true,'water-toggle':true};
 Object.entries(defaults).forEach(([id,value])=>{const input=$(id);if(input&&input.checked!==value){input.checked=value;input.dispatchEvent(new Event('change',{bubbles:true}))}});
 document.querySelector('[data-time="evening"]')?.click();document.querySelector('[data-weather="clear"]')?.click();document.querySelector('[data-camera="iso"]')?.click();
 clearDestination();document.querySelectorAll('[data-place],[data-neighborhood]').forEach(b=>b.classList.remove('active'));
 $('panel').classList.remove('closed');$('menu-toggle').setAttribute('aria-expanded','true');
 map.flyTo({...DAMASCUS,duration:1300});savePreferences();toast('تمت إعادة إعدادات المشهد إلى الوضع الافتراضي');
}
$('reset-settings').addEventListener('click',resetPreferences);
document.addEventListener('change',event=>{if(event.target.matches('.switch input'))savePreferences()});
document.querySelectorAll('[data-time],[data-weather],[data-camera],[data-place]').forEach(button=>button.addEventListener('click',()=>setTimeout(savePreferences,0)));
$('menu-toggle').addEventListener('click',()=>setTimeout(savePreferences,0));
$('close-panel').addEventListener('click',()=>setTimeout(savePreferences,0));

// تثبيت كتطبيق ويب تقدمي: تخزين ملفات الواجهة فقط، بينما تحتاج الخرائط وبياناتها إلى الإنترنت.
if('serviceWorker' in navigator && location.protocol.startsWith('http')){
 const registerSW=()=>navigator.serviceWorker.register('./sw.js').catch(error=>console.warn('Service worker:',error));
 if(document.readyState==='complete')registerSW();else window.addEventListener('load',registerSW);
}
