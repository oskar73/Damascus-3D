const DAMASCUS = { center: [36.2765, 33.5138], zoom: 14.15, pitch: 58, bearing: -18 };
const map = new maplibregl.Map({
  container: 'map',
  style: 'https://tiles.openfreemap.org/styles/liberty',
  center: DAMASCUS.center,
  zoom: DAMASCUS.zoom,
  pitch: DAMASCUS.pitch,
  bearing: DAMASCUS.bearing,
  maxPitch: 85,
  antialias: true,
  attributionControl: true
});
map.addControl(new maplibregl.NavigationControl({showCompass:false}), 'bottom-left');
let buildingLayerId = null;
let currentTime = 'day';
let currentWeather = 'clear';
const $ = (id) => document.getElementById(id);
function toast(message){const el=$('toast');el.textContent=message;el.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('show'),2600)}
function findBuildingLayer(){const layers=map.getStyle().layers||[];return layers.find(l=>/building/i.test(l['source-layer']||'') && l.type==='fill')}
function add3DBuildings(){
  if(map.getLayer('damascus-3d-buildings'))return;
  const sourceLayer=findBuildingLayer();
  if(!sourceLayer){toast('3D building data is not available in this map style.');return;}
  buildingLayerId=sourceLayer.id;
  map.addLayer({id:'damascus-3d-buildings',type:'fill-extrusion',source:sourceLayer.source,'source-layer':sourceLayer['source-layer'],minzoom:13,
    filter:['!=',['get','hide_3d'],true],
    paint:{'fill-extrusion-color':['interpolate',['linear'],['coalesce',['get','render_height'],['get','height'],8],0,'#d8d3c7',20,'#c6bda9',70,'#aaa18e'],'fill-extrusion-height':['interpolate',['linear'],['zoom'],13,0,15,['coalesce',['get','render_height'],['get','height'],8]],'fill-extrusion-base':['coalesce',['get','render_min_height'],['get','min_height'],0],'fill-extrusion-opacity':0.94}
  },sourceLayer.id);
}
function applyTime(time){currentTime=time;document.querySelectorAll('[data-time]').forEach(b=>b.classList.toggle('active',b.dataset.time===time));
  const styles={day:{bg:'#d9d6ca',fog:'#d9d6ca',horizon:0.9},evening:{bg:'#b88f7a',fog:'#c7a18c',horizon:0.55},night:{bg:'#111a2a',fog:'#18263a',horizon:0.18}};
  const s=styles[time];map.setPaintProperty('background','background-color',s.bg);if(map.setFog)map.setFog({color:s.fog,'high-color':time==='night'?'#243b5a':'#d9c6ae','horizon-blend':s.horizon,'space-color':time==='night'?'#080e1b':'#b9c8d0','star-intensity':time==='night'?0.35:0});
  if(map.getLayer('damascus-3d-buildings'))map.setPaintProperty('damascus-3d-buildings','fill-extrusion-color',time==='night'?'#596477':time==='evening'?'#b9a18b':'#c9c2b4');
}
function applyWeather(weather){currentWeather=weather;document.querySelectorAll('[data-weather]').forEach(b=>b.classList.toggle('active',b.dataset.weather===weather));$('weather').className=weather==='clear'?'':weather; if(weather==='fog'&&map.setFog)map.setFog({color:'#d8dfdf','high-color':'#eef0ed','horizon-blend':0.85,'space-color':'#cbd2d1'});else applyTime(currentTime)}
map.on('load',()=>{add3DBuildings();applyTime('day');map.setSky({});});
map.on('error',e=>{if(e.error)console.warn('Map error:',e.error.message)});
document.querySelectorAll('[data-time]').forEach(b=>b.addEventListener('click',()=>applyTime(b.dataset.time)));
document.querySelectorAll('[data-weather]').forEach(b=>b.addEventListener('click',()=>applyWeather(b.dataset.weather)));
$('menu-toggle').addEventListener('click',()=>$('panel').classList.toggle('closed'));
$('close-panel').addEventListener('click',()=>$('panel').classList.add('closed'));
$('zoom-in').addEventListener('click',()=>map.zoomIn());$('zoom-out').addEventListener('click',()=>map.zoomOut());$('north').addEventListener('click',()=>map.easeTo({bearing:0,pitch:map.getPitch(),duration:700}));
$('locate').addEventListener('click',()=>map.flyTo({...DAMASCUS,duration:1600}));
$('buildings').addEventListener('change',e=>{if(map.getLayer('damascus-3d-buildings'))map.setLayoutProperty('damascus-3d-buildings','visibility',e.target.checked?'visible':'none')});
$('labels').addEventListener('change',e=>{(map.getStyle().layers||[]).filter(l=>/label|place|poi/i.test(l.id)).forEach(l=>{try{map.setLayoutProperty(l.id,'visibility',e.target.checked?'visible':'none')}catch(_){}})});
$('terrain').addEventListener('change',e=>toast(e.target.checked?'Terrain elevation requires a DEM tile provider in this deployment.':'Terrain display off.'));
$('search-form').addEventListener('submit',async e=>{e.preventDefault();const q=$('search-input').value.trim();if(!q)return;try{const r=await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&city='+encodeURIComponent(q+', Damascus, Syria'));const data=await r.json();if(data[0])map.flyTo({center:[+data[0].lon,+data[0].lat],zoom:16,pitch:60,duration:1500});else toast('No matching place found.')}catch(_){toast('Search is temporarily unavailable.')}});
