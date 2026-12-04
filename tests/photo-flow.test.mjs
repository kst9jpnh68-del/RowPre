import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

// Optional DOM integration suite. No browser, camera or AI provider is contacted.
// Run with a local jsdom installation, or CALORIA_JSDOM_PATH=/absolute/path/to/jsdom.
let JSDOM;
try {
  ({JSDOM} = await import(process.env.CALORIA_JSDOM_PATH
    ? pathToFileURL(`${process.env.CALORIA_JSDOM_PATH}/lib/api.js`).href
    : 'jsdom'));
} catch (error) {
  if (process.env.CALORIA_JSDOM_PATH || error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
}
const options = {skip: JSDOM ? false : 'Install jsdom or set CALORIA_JSDOM_PATH for DOM integration checks.'};
const realSetTimeout = globalThis.setTimeout;
const realClearTimeout = globalThis.clearTimeout;
const pause = () => new Promise(resolve => realSetTimeout(resolve, 3));
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes,no) => {resolve=yes; reject=no;});
  return {promise,resolve,reject};
};
const imageBytes = Uint8Array.from([255,216,255,224,0,16,74,70,73,70,0,1,255,217]);
const imageData = `data:image/jpeg;base64,${Buffer.from(imageBytes).toString('base64')}`;
const result = (dish='Рис с курицей') => ({
  dish,
  items:[
    {name:'Рис отварной',grams:200,kcal:260,protein:5.4,fat:.6,carbs:56},
    {name:'Курица',grams:150,kcal:240,protein:45,fat:6,carbs:0}
  ],
  kcal_low:430,kcal_high:610,assumptions:'Вес оценён по фото.',clarification:''
});
const response = (value,status=200) => new Response(JSON.stringify(value),{
  status,headers:{'content-type':'application/json'}
});
let mountNumber=0;

async function mount(t,{url='https://caloria.test/#add-photo',status,analyze,initialState,apiBase,confirm=()=>true}={}) {
  const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
  const dom=new JSDOM(html,{url,pretendToBeVisual:true});
  const {window}=dom;
  if(apiBase!==undefined){
    const meta=window.document.querySelector('meta[name="caloria-photo-api"]')||window.document.createElement('meta');
    meta.name='caloria-photo-api';meta.content=apiBase;window.document.head.append(meta);
  }
  const calls=[];
  const timers=new Set();
  const originals=new Map();
  const replace=(name,value)=>{
    originals.set(name,Object.getOwnPropertyDescriptor(globalThis,name));
    Object.defineProperty(globalThis,name,{value,writable:true,configurable:true});
  };
  window.scrollTo=()=>{};
  window.confirm=confirm;
  window.HTMLElement.prototype.scrollIntoView=()=>{};
  window.Telegram={WebApp:{initData:'fixture-signed-telegram-data',ready(){},expand(){},BackButton:{show(){},hide(){},onClick(){}}}};
  window.HTMLCanvasElement.prototype.getContext=()=>({fillRect(){},drawImage(){}});
  window.HTMLCanvasElement.prototype.toDataURL=()=>imageData;
  window.HTMLCanvasElement.prototype.toBlob=function(callback){callback(new Blob([imageBytes],{type:'image/jpeg'}));};
  class FixtureImage {
    naturalWidth=1000;
    naturalHeight=800;
    set src(value){this._src=value;queueMicrotask(()=>this.onload?.());}
    get src(){return this._src;}
  }
  if(initialState) window.localStorage.setItem('caloria-v2',JSON.stringify(initialState));
  for(const [name,value] of Object.entries({window,document:window.document,location:window.location,localStorage:window.localStorage,CustomEvent:window.CustomEvent,Image:FixtureImage})) replace(name,value);
  replace('setTimeout',(callback,delay,...args)=>{
    const timer=realSetTimeout(()=>{timers.delete(timer);callback(...args);},delay);
    timers.add(timer);return timer;
  });
  replace('clearTimeout',timer=>{timers.delete(timer);realClearTimeout(timer);});
  replace('fetch',async(input,init={})=>{
    const call={url:String(input),...init};calls.push(call);
    if(call.url.endsWith('/api/status')) return status ? status(call) : response({analysisAvailable:true});
    if(call.url.endsWith('/api/analyze')) return analyze ? analyze(call) : response(result());
    throw new Error(`Unexpected network path ${call.url}`);
  });
  t.after(()=>{
    for(const timer of timers) realClearTimeout(timer);
    dom.window.close();
    for(const [name,descriptor] of originals){
      if(descriptor) Object.defineProperty(globalThis,name,descriptor); else delete globalThis[name];
    }
  });
  const module=await import(new URL(`../app.js?photo-flow=${++mountNumber}`,import.meta.url));
  const $=id=>window.document.getElementById(id);
  const until=async(predicate,label='DOM condition')=>{
    for(let i=0;i<150;i++){if(predicate())return;await pause();}
    assert.fail(`${label} did not become true. Status: ${$('photo-status')?.textContent}`);
  };
  const select=async(id='meal-photo',name='meal.jpg')=>{
    const input=$(id);
    assert.ok(input,`Input ${id} exists`);
    Object.defineProperty(input,'files',{value:[new File([imageBytes],name,{type:'image/jpeg'})],configurable:true});
    input.dispatchEvent(new window.Event('change',{bubbles:true}));
    await pause();
  };
  const input=(id,value)=>{
    $(id).value=String(value);
    $(id).dispatchEvent(new window.Event('input',{bubbles:true}));
    $(id).dispatchEvent(new window.Event('change',{bubbles:true}));
  };
  const analyzeCalls=()=>calls.filter(call=>call.url.endsWith('/api/analyze'));
  return {$,window,calls,analyzeCalls,select,input,until,snapshot:module.getAppSnapshot};
}

function addManualDish(app) {
  app.$('tab-manual').click();
  for(const [id,value] of Object.entries({'manual-name':'Моя ручная запись','manual-basis':'portion','manual-grams':100,'manual-kcal':100,'manual-protein':10,'manual-fat':2,'manual-carbs':10})) app.$(id).value=String(value);
  app.$('manual-form').dispatchEvent(new app.window.Event('submit',{bubbles:true,cancelable:true}));
}

test('gallery photo identifies a complete dish automatically; changing whole portion scales macros and only Save logs it',options,async t=>{
  const app=await mount(t);
  assert.equal(app.$('tab-photo').getAttribute('aria-selected'),'true');
  assert.equal(app.$('photo-context').value,'');
  await app.select();
  await app.until(()=>app.$('dish-name').value==='Рис с курицей','automatic analysis');
  assert.equal(app.analyzeCalls().length,1);
  assert.ok(!app.analyzeCalls()[0].body.get('context'),'No manual food description is required or supplied.');
  assert.equal(app.analyzeCalls()[0].headers['X-Telegram-Init-Data'],'fixture-signed-telegram-data');
  assert.equal(app.$('draft-kcal').textContent,'500');
  assert.equal(app.$('draft-protein').textContent,'50,4');
  assert.equal(app.$('draft-fat').textContent,'6,6');
  assert.equal(app.$('draft-carbs').textContent,'56');
  assert.equal(app.snapshot().entries.length,0);
  app.input('photo-portion',700);
  assert.equal(app.$('draft-kcal').textContent,'1 000');
  assert.equal(app.$('draft-protein').textContent,'100,8');
  assert.equal(app.$('draft-fat').textContent,'13,2');
  assert.equal(app.$('draft-carbs').textContent,'112');
  app.$('save-meal').click();
  assert.equal(app.snapshot().entries.length,1);
  const saved=app.snapshot().entries[0];
  assert.equal(saved.name,'Рис с курицей');
  assert.equal(saved.grams,700);
  assert.equal(saved.nutrients.kcal,1000);
  assert.equal(saved.source,'photo');
  assert.equal(saved.nutrients.fiber,null);
});

test('camera selection uses the same automatic pipeline without product selection or typed context',options,async t=>{
  const app=await mount(t);
  await app.select('meal-camera');
  await app.until(()=>app.$('dish-name').value==='Рис с курицей');
  assert.equal(app.analyzeCalls().length,1);
  assert.equal(app.$('photo-context').value,'');
  assert.equal(app.$('method-products').hidden,true);
  assert.equal(app.snapshot().entries.length,0);
});

test('a photo selected before service readiness waits, then analyzes exactly once',options,async t=>{
  const gate=deferred();
  const app=await mount(t,{status:()=>gate.promise});
  await app.select();
  assert.equal(app.analyzeCalls().length,0);
  gate.resolve(response({analysisAvailable:true}));
  await app.until(()=>app.$('dish-name').value==='Рис с курицей');
  assert.equal(app.analyzeCalls().length,1);
});

test('no-food response creates no invented dish, zeros or diary entry',options,async t=>{
  const app=await mount(t,{analyze:()=>response({error:'Не удалось распознать еду. Сними блюдо крупнее.',code:'NO_FOOD'},422)});
  await app.select();
  await app.until(()=>app.$('photo-status').classList.contains('error'));
  assert.match(app.$('photo-status').textContent,/еду|блюдо/);
  assert.equal(app.$('dish-name').value,'');
  assert.equal(app.$('draft-totals').hidden,true);
  assert.equal(app.snapshot().entries.length,0);
  assert.equal(app.$('photo-preview-wrap').hidden,false);
});

test('late response for a replaced photo cannot overwrite the newer meal',options,async t=>{
  const first=deferred(),second=deferred();
  let request=0;
  const app=await mount(t,{analyze:()=>++request===1?first.promise:second.promise});
  await app.select();
  await app.until(()=>app.analyzeCalls().length===1);
  await app.select('meal-photo','new-meal.jpg');
  await app.until(()=>app.analyzeCalls().length===2);
  second.resolve(response(result('Новый обед')));
  await app.until(()=>app.$('dish-name').value==='Новый обед');
  first.resolve(response(result('Старое фото')));
  await pause();await pause();
  assert.equal(app.$('dish-name').value,'Новый обед');
  assert.equal(app.snapshot().entries.length,0);
});

test('removing a photo invalidates its pending result even if the provider ignores abort',options,async t=>{
  const gate=deferred();
  const app=await mount(t,{analyze:()=>gate.promise});
  await app.select();
  await app.until(()=>app.analyzeCalls().length===1);
  app.$('remove-photo').click();
  gate.resolve(response(result()));
  await pause();await pause();
  assert.equal(app.$('photo-preview-wrap').hidden,true);
  assert.equal(app.$('draft-totals').hidden,true);
  assert.equal(app.$('dish-name').value,'');
  assert.equal(app.snapshot().entries.length,0);
});

test('a failed request retains the photo and a single explicit retry can recover',options,async t=>{
  let request=0;
  const app=await mount(t,{analyze:()=>++request===1?response({error:'Сервис временно недоступен.',code:'UPSTREAM_ERROR'},503):response(result())});
  await app.select();
  await app.until(()=>app.$('photo-status').classList.contains('error'));
  assert.equal(app.$('photo-preview-wrap').hidden,false);
  assert.equal(app.$('draft-totals').hidden,true);
  app.$('analyze-photo').click();
  app.$('analyze-photo').click();
  await app.until(()=>app.$('dish-name').value==='Рис с курицей');
  assert.equal(app.analyzeCalls().length,2);
});

test('unconfigured public Pages does not issue fake analysis or show a successful estimate',options,async t=>{
  const app=await mount(t,{url:'https://kst9jpnh68-del.github.io/RowPre/#add-photo',apiBase:''});
  await app.select();
  await pause();await pause();
  assert.equal(app.calls.length,0);
  assert.equal(app.$('draft-totals').hidden,true);
  assert.match(app.$('photo-analysis-info').textContent,/не подключ|недоступ|подключен/i);
  assert.equal(app.snapshot().entries.length,0);
});

test('a configured HTTPS service is used from Pages without changing the diary origin',options,async t=>{
  const app=await mount(t,{url:'https://kst9jpnh68-del.github.io/RowPre/#add-photo',apiBase:'https://photo.caloria.test/'});
  await app.select();
  await app.until(()=>app.$('dish-name').value==='Рис с курицей');
  assert.ok(app.calls.every(call=>call.url.startsWith('https://photo.caloria.test/api/')));
  assert.equal(app.window.location.origin,'https://kst9jpnh68-del.github.io');
});

test('adding a manual dish while analysis runs prevents its late result from replacing manual work',options,async t=>{
  const gate=deferred();
  const app=await mount(t,{analyze:()=>gate.promise});
  await app.select();
  await app.until(()=>app.analyzeCalls().length===1);
  addManualDish(app);
  assert.equal(app.$('draft-kcal').textContent,'100');
  gate.resolve(response(result()));
  await pause();await pause();
  assert.match(app.$('draft-items').textContent,/Моя ручная запись/);
  assert.equal(app.$('draft-kcal').textContent,'100');
  assert.equal(app.snapshot().entries.length,0);
});

test('manual input during initial service check invalidates the queued automatic analysis',options,async t=>{
  const gate=deferred();
  const app=await mount(t,{status:()=>gate.promise});
  await app.select();
  await app.until(()=>!app.$('photo-preview-wrap').hidden);
  addManualDish(app);
  assert.equal(app.$('draft-kcal').textContent,'100');
  gate.resolve(response({analysisAvailable:true}));
  await pause();await pause();await pause();
  assert.equal(app.analyzeCalls().length,0);
  assert.match(app.$('draft-items').textContent,/Моя ручная запись/);
  assert.equal(app.$('draft-kcal').textContent,'100');
});

test('leaving the photo page may finish analysis but never creates a consumed-food record',options,async t=>{
  const gate=deferred();
  const app=await mount(t,{analyze:()=>gate.promise});
  await app.select();
  await app.until(()=>app.analyzeCalls().length===1);
  app.window.location.hash='diary';
  await pause();
  gate.resolve(response(result()));
  await app.until(()=>app.$('dish-name').value==='Рис с курицей');
  assert.equal(app.$('page-diary').hidden,false);
  assert.equal(app.snapshot().entries.length,0);
});

test('photo analysis failure leaves a previously saved diary and settings intact',options,async t=>{
  const initialState={version:2,entries:[{id:'saved-1',name:'Завтрак',date:'2026-12-03',meal:'breakfast',grams:100,nutrients:{kcal:120,protein:10,fat:4,carbs:11,fiber:null,sugar:null,sodium:null},source:'manual',createdAt:1,updatedAt:1}],settings:{name:'Тест',calorieGoal:2200},water:{'2026-12-03':250}};
  const app=await mount(t,{initialState,analyze:()=>response({error:'Не удалось распознать еду.',code:'NO_FOOD'},422)});
  const savedBefore=app.window.localStorage.getItem('caloria-v2');
  await app.select();
  await app.until(()=>app.$('photo-status').classList.contains('error'));
  assert.equal(app.window.localStorage.getItem('caloria-v2'),savedBefore);
  assert.deepEqual(app.snapshot().entries,initialState.entries);
  assert.deepEqual(app.snapshot().settings,initialState.settings);
});

test('water can be removed after reopening the diary, without affecting another date', options, async t => {
  const date = '2026-12-03';
  const otherDate = '2026-12-02';
  const initialState = {
    version: 2,
    entries: [],
    settings: { name: '', calorieGoal: null },
    water: { [date]: 375, [otherDate]: 750 }
  };
  let saved;

  await t.test('subtracts one glass from a saved total', async t => {
    const app = await mount(t, { url: 'https://caloria.test/#home', initialState });
    app.input('home-date-input', date);
    app.$('remove-water').click();
    assert.equal(app.$('water-total').textContent, '125 мл');
    saved = JSON.parse(app.window.localStorage.getItem('caloria-v2'));
    assert.deepEqual(saved.water, { [date]: 125, [otherDate]: 750 });
  });

  await t.test('a smaller remainder can be cleared, then adding works again', async t => {
    const app = await mount(t, { url: 'https://caloria.test/#home', initialState: saved });
    app.input('home-date-input', date);
    const remove = app.$('remove-water');
    assert.equal(app.$('water-total').textContent, '125 мл');
    remove.click();
    assert.equal(app.$('water-total').textContent, '0 мл');
    assert.equal(remove.disabled, true);
    app.input('home-date-input', otherDate);
    assert.equal(app.$('water-total').textContent, '750 мл');
    assert.equal(remove.disabled, false);
    app.input('home-date-input', date);
    app.$('add-water').click();
    assert.equal(app.$('water-total').textContent, '250 мл');
    assert.equal(remove.disabled, false);
  });
});
