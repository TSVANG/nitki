const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root,'index.html'),'utf8');
const context = {window:{addEventListener(){},vkBridge:{}}, document:{addEventListener(){},hidden:false}, console:{warn(){}}, URLSearchParams, location:{search:''}, setTimeout, clearTimeout, Audio:class{}, localStorage:{getItem(){return null},setItem(){}}};
vm.createContext(context);
for (const match of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)) vm.runInContext(match[1],context);
vm.runInContext('this.Game = Game; this.MODES = MODES; this.KEY = STORAGE_KEY;',context);
function player(overrides={}) { return Object.assign(context.Game.prototype.getDefaultPlayer(),overrides); }
function game(data=player()) {
 const g = Object.create(context.Game.prototype);
 Object.assign(g,{player:data,state:'playing',localStorageKey:context.KEY+'_42',inVK:true,vkInitialized:true,cloudSyncComplete:false,startupPending:false,isSavingToCloud:false,pendingCloudData:null,retryDelay:1500});
 for(const name of ['updateUIPlayer','renderMenu','applySettingsToUI','updateDailyState']) g[name]=()=>{};
 g.setSyncStatus=(message)=>g.status=message;
 g.scheduleSyncRetry=()=>g.retryScheduled=true;
 return g;
}
test('all local media and entrypoint resources exist with exact filename case',()=>{
 const paths=[...html.matchAll(/(?:src=|url\()\s*['"]([^'"()]+)['"]/g)].map(m=>m[1]);
 paths.push(...[...html.matchAll(/['"]([^'"\n]+\.(?:mp3|wav|png))['"]/g)].map(m=>m[1]));
 paths.push('assets/ui.css');
 for(const path of paths.filter(x=>!x.startsWith('http')&&!x.includes('${'))) assert.ok(fs.existsSync(root+'/'+path) && fs.readdirSync(require('node:path').dirname(root+'/'+path)).includes(require('node:path').basename(path)),path);
 assert.equal((html.match(/<script[^>]+src="https:/g)||[]).length,0);
});
test('each mode unlocks only after ten previous levels',()=>{
 const g=game();
 assert.equal(g.isModeUnlocked(0),true);
 for(let i=1;i<context.MODES.length;i++) assert.equal(g.isModeUnlocked(i),false);
 g.player.progress.m2=10; assert.equal(g.isModeUnlocked(1),false);
 g.player.progress.m2=11; assert.equal(g.isModeUnlocked(1),true);
 assert.equal(g.isModeUnlocked(2),false);
 g.player.progress.m3=11; assert.equal(g.isModeUnlocked(2),true);
 g.player.progress.m11=4; assert.equal(g.isModeUnlocked(8),false);
});
test('level ten offers the next mode from its own first level',()=>{
 const g=game();g.currentMode=context.MODES[0];g.levelNum=9;g.state='won';g.isDaily=false;
 assert.equal(g.getNextModeOffer(),-1);
 g.levelNum=10;g.player.progress.m2=11;
 g.player.progress.m3=3;
 assert.equal(g.getNextModeOffer(),1);
 let started=false;g.checkTutorialAndStart=()=>started=true;
 g.startNextMode();assert.equal(started,true);assert.equal(g.currentMode.id,'m3');assert.equal(g.levelNum,1);
 g.state='won';g.startLevel=()=>{};g.nextLevel();assert.equal(g.levelNum,2);
 assert.equal(g.player.progress.m3,3);
 g.levelNum=10;g.currentMode=context.MODES.at(-1);assert.equal(g.getNextModeOffer(),-1);
 g.currentMode=context.MODES[0];g.isDaily=true;assert.equal(g.getNextModeOffer(),-1);
});
test('all ten cards remain visible, including all locked modes',()=>{
 const g=game();const elements={};
 context.document.getElementById=id=>elements[id]??=( {style:{},classList:{add(){},remove(){}},innerHTML:''} );
 context.Game.prototype.renderMenu.call(g);
 assert.equal((elements.modesContainer.innerHTML.match(/role="button"/g)||[]).length,10);
 assert.equal((elements.modesContainer.innerHTML.match(/aria-disabled="true"/g)||[]).length,9);
 assert.equal(elements.modesContainer.innerHTML.includes('title='),false);
 assert.ok(elements.modesContainer.innerHTML.includes('Пройдите 10 уровней «Путаница»'));
 assert.equal(elements.modesContainer.innerHTML.includes(context.MODES[1].desc),false);
 g.player.progress.m2=11;context.Game.prototype.renderMenu.call(g);
 assert.ok(elements.modesContainer.innerHTML.includes(context.MODES[1].desc));
});
test('all nine unlock boundaries require the entire previous chain',()=>{
 const g=game();
 for(let i=0;i<context.MODES.length-1;i++){
  g.player.progress[context.MODES[i].id]=10;assert.equal(g.isModeUnlocked(i+1),false);
  g.player.progress[context.MODES[i].id]=11;assert.equal(g.isModeUnlocked(i+1),true);
 }
 g.player.progress.m2=1;for(let i=1;i<context.MODES.length;i++)assert.equal(g.isModeUnlocked(i),false);
});
test('PC, Android and iOS share mode progress through the same VK storage key',async()=>{
 let remote='';const keys=[];
 const bridge=async(method,params)=>{keys.push(method==='VKWebAppStorageGet'?params.keys[0]:params.key);return method==='VKWebAppStorageGet'?{keys:[{key:context.KEY,value:remote}]}:(remote=params.value,{result:true});};
 const pc=game(),android=game(),ios=game();
 for(const g of [pc,android,ios])g.bridgeSend=bridge;
 await pc.syncFromCloud();pc.player.progress.m2=11;pc.savePlayer();await pc.flushCloudSave();
 await android.syncFromCloud();assert.equal(android.player.progress.m2,11);
 android.player.progress.m3=11;android.savePlayer();await android.flushCloudSave();
 await ios.syncFromCloud();assert.equal(ios.isModeUnlocked(2),true);
 ios.player.progress.m4=4;ios.savePlayer();await ios.flushCloudSave();
 await pc.syncFromCloud();assert.equal(pc.player.progress.m4,4);
 assert.ok(keys.every(key=>key===context.KEY));
});
test('locked game and premature next-level calls cannot bypass progression',()=>{
 const g=game(); let started=false;
 g.checkTutorialAndStart=()=>started=true;
 g.startGame(1); assert.equal(started,false);
 g.startGame(0); assert.equal(started,true);
 g.nextLevel(); assert.equal(g.levelNum,1);
});
test('failed or malformed cloud reads never authorize cloud writes', async()=>{
 for(const response of [()=>Promise.reject(Error('offline')),async()=>({}),async()=>({keys:[{key:context.KEY,value:'{broken'}]})]) {
  const g=game(); let writes=0;
  g.bridgeSend=async(method)=>method==='VKWebAppStorageGet'?response():(writes++,{result:true});
  await g.syncFromCloud();
  g.savePlayer(true); await g.flushCloudSave();
  assert.equal(writes,0); assert.equal(g.cloudSyncComplete,false); assert.ok(g.retryScheduled);
 }
});
test('progress, XP, settings and achievements transfer to a clean second platform',async()=>{
 let cloud='';
 const bridge=async(method,params)=>method==='VKWebAppStorageGet'?{keys:[{key:context.KEY,value:cloud}]}:(cloud=params.value,{result:true});
 const desktop=game(player({level:4,xp:25,progress:{m2:11,m3:5},achievements:{first_steps:true},settings:{music:0,sound:75,theme:'light'}}));
 desktop.bridgeSend=bridge;
 await desktop.syncFromCloud(); await desktop.flushCloudSave();
 const phone=game(); phone.bridgeSend=bridge;
 await phone.syncFromCloud(); await phone.flushCloudSave();
 assert.equal(phone.player.progress.m2,11); assert.equal(phone.player.progress.m3,5);
 assert.equal(phone.player.level,4); assert.equal(phone.player.settings.music,0);
 assert.equal(phone.player.achievements.first_steps,true); assert.ok(phone.isModeUnlocked(1));
 assert.ok(Buffer.byteLength(cloud)<4096);
});
test('write failure retains latest pending data and retries without dropping it',async()=>{
 const g=game(); g.cloudSyncComplete=true;
 g.pendingCloudData='first'; g.bridgeSend=async()=>{throw Error('offline')};
 await g.flushCloudSave(); assert.equal(g.pendingCloudData,'first'); assert.ok(g.retryScheduled);
 g.pendingCloudData='latest'; let sent;
 g.bridgeSend=async(method,params)=>{sent=params.value;return {result:true}};
 await g.flushCloudSave(); assert.equal(sent,'latest'); assert.equal(g.pendingCloudData,null);
});
test('read refreshes coalesce and merge newer progress before writing',async()=>{
 const g=game(player({progress:{m2:3}})); let reads=0; let release;
 const pending=new Promise(resolve=>release=resolve);
 g.bridgeSend=async(method)=>{if(method==='VKWebAppStorageGet'){reads++; await pending;return {keys:[{key:context.KEY,value:JSON.stringify(player({progress:{m2:12}}))}]}}return {result:true}};
 const a=g.syncFromCloud(),b=g.syncFromCloud();
 g.player.progress.m3=3; g.savePlayer(); release(); await Promise.all([a,b]);
 assert.equal(reads,1); assert.equal(g.player.progress.m2,12); assert.equal(g.player.progress.m3,3);
});
test('new reset wins over old progress even if old platform later saved its settings',()=>{
 const g=game();
 const reset=player({resetTimestamp:200,updatedAt:250});
 const old=player({updatedAt:300,progress:{m2:40}});
 assert.equal(g.mergePlayerData(old,reset).progress.m2,1);
 assert.equal(g.mergePlayerData(reset,old).progress.m2,1);
});
test('one VK account never loads the shared cache of another account',()=>{
 const g=game(); const requested=[];
 context.localStorage.getItem=key=>{requested.push(key);return null};
 g.loadLocalPlayer(); assert.deepEqual(requested,[context.KEY+'_42']);
});
test('invalid volume values are normalized',()=>{
 const g=game(); const p=g.normalizePlayer(player({settings:{music:400,sound:'invalid'}}));
 assert.equal(p.settings.music,100);assert.equal(p.settings.sound,50);
});
test('rotation keeps nodes and walls in the playable area and preserves elastic strain',()=>{
 const g=game();Object.assign(g,{width:390,height:844,TOP_UI_BOUNDARY:150,BOTTOM_UI_BOUNDARY:824,hasBanner:false,
 canvas:{style:{}},ctx:{scale(){}},audio:{setStretchSound(){}},walls:[{x:100,y:250,w:40,h:100}],
 nodes:[{x:80,y:250},{x:300,y:600}],edges:[{from:0,to:1,type:'elastic',maxLength:700}]});
 context.window.innerWidth=844;context.window.innerHeight=390;context.window.devicePixelRatio=3;
 const before=Math.hypot(220,350)/700;g.resize();
 assert.equal(g.canvas.width,844*3);assert.equal(g.canvas.height,390*3);
 for(const n of g.nodes){assert.ok(n.y>=g.TOP_UI_BOUNDARY);assert.ok(n.y<=g.BOTTOM_UI_BOUNDARY);assert.equal(n.x,n.targetX);}
 const w=g.walls[0];assert.ok(w.y>=g.TOP_UI_BOUNDARY&&w.y+w.h<=g.BOTTOM_UI_BOUNDARY);
 const after=Math.hypot(g.nodes[0].x-g.nodes[1].x,g.nodes[0].y-g.nodes[1].y)/g.edges[0].maxLength;
 assert.ok(Math.abs(before-after)<1e-10);
});

