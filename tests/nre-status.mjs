import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import '../nre-status.js';
import '../duck-river-live.js';
const now=Date.parse('2026-10-13T03:15:00Z');
const sms={source:'forwarded_sms',reported_status:'CONDITIONAL',effective_at:'2026-10-12T19:15:00Z',received_at:'2026-10-13T00:57:21Z',message:'ShellMAP Advice: Duck Bay - Duck Bay is CONDITIONALLY OPEN (DEPURATION ONLY) as of 0615 Hrs 13/10/2026.'};
const classification={area:'Duck Bay Harvest Area',statusLabel:'OPEN',classificationNotice:'2026/056',effectiveFrom:'1135hrs 05/10/2026',checkedAt:new Date(now-60000).toISOString(),available:true};
const resolve=(c=classification,s=sms,available=true)=>TOCNre.resolve({classification:c,sms:s,smsAvailable:available,now});
assert.equal(resolve().basis,'sms');assert.equal(resolve().label,'CONDITIONALLY OPEN — DEPURATION ONLY');assert.equal(resolve().canHarvest,false);
const matched={...classification,statusLabel:'OPEN (CONDITIONAL)',effectiveFrom:'0615hrs 13/10/2026',details:'Fish must be transferred for depuration.'};
assert.equal(resolve(matched).basis,'both');assert.equal(resolve(matched).confirmation,'Now verified by text and classification');assert.equal(resolve(matched).canHarvest,false);
assert.equal(resolve({...matched,effectiveFrom:'0615hrs 12/10/2026'}).basis,'sms');
assert.equal(resolve({...matched,details:'Other conditions apply'}).basis,'sms');
assert.equal(resolve({...matched,checkedAt:new Date(now-31*60000).toISOString()}).basis,'sms');
assert.equal(resolve(classification,{...sms,reported_status:'CLOSED'}).status,'CLOSED');
assert.equal(resolve(classification,{...sms,reported_status:'OPEN'}).basis,'sms');
assert.equal(resolve(classification,{...sms,reported_status:'OPEN'}).canHarvest,true);
assert.equal(resolve(classification,{...sms,reported_status:'UNKNOWN'}).status,'UNVERIFIED');
assert.equal(resolve(classification,null).basis,'classification');
assert.equal(resolve(classification,null,false).canHarvest,false);
assert.equal(resolve(classification,{...sms,source:'historical_user_screenshot_test'}).basis,'classification');
assert.equal(resolve(matched,sms,false).canHarvest,false);
const openSms={...sms,reported_status:'OPEN',message:'ShellMAP Advice: Duck Bay - Duck Bay is OPEN.'};
assert.equal(resolve({...classification,effectiveFrom:'0615hrs 13/10/2026'},openSms).canHarvest,true);
const laterClosure={...classification,statusLabel:'CLOSED',effectiveFrom:'0800hrs 13/10/2026'};
assert.equal(resolve(laterClosure,openSms).status,'CLOSED');assert.equal(resolve(laterClosure,openSms).canHarvest,false);
const laterCondition={...laterClosure,statusLabel:'OPEN (CONDITIONAL)',details:'Depuration only.'};
assert.equal(resolve(laterCondition,openSms).status,'CONDITIONAL');assert.equal(resolve(laterCondition,openSms).canHarvest,false);
assert.equal(TOCNre.effectiveTime('0615hrs 13/10/2026'),Date.parse(sms.effective_at));
assert.equal(TOCNre.effectiveTime('0615hrs 13/07/2026'),Date.parse('2026-07-12T20:15:00Z'));
// Run the actual public-card rendering with a minimal DOM; message strings must never become HTML.
class Element{constructor(tag='div'){this.tag=tag;this.style={};this.children=[];this.textContent='';}replaceChildren(){this.children=[];}appendChild(x){this.children.push(x);}querySelector(){return this.firstStrong||(this.firstStrong=new Element('strong'));}}
const elements={};const document={getElementById:id=>elements[id]||(elements[id]=new Element()),createElement:tag=>new Element(tag)};
const window={supabase:{createClient:()=>({})},TOC_SUPABASE_URL:'https://local.invalid',TOC_SUPABASE_PUBLISHABLE_KEY:'local',TOCNre,TOCDuckRiver};
const context=vm.createContext({window,document,TOCNre,Date,Intl,console});
const html=fs.readFileSync(new URL('../control-new.html',import.meta.url),'utf8');
const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(x=>x[1]);
for(const script of scripts)new vm.Script(script);
for(const x of fs.readFileSync(new URL('../admin.html',import.meta.url),'utf8').matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(x[1]);
const script=scripts.find(x=>x.includes('var KEY="toc-smithton-control-v6"'));
const definitions=script.slice(0,script.indexOf('load();render();updateNreVerificationDisplay();init();'));
vm.runInContext(definitions+'window.configure=function(c,s){nreAutoVerification=c;nreSmsReport=s;nreSmsAvailable=true;updateNreVerificationDisplay();};})();',context);
window.configure(classification,{...sms,message:'<img src=x onerror=alert(1)>\n'+sms.message});
assert.equal(elements.publicNreBadge.textContent,elements.nreSmsBadge.textContent);
const quote=elements.nreSmsContent.children.find(x=>x.tag==='blockquote');assert.ok(quote.textContent.startsWith('<img'));assert.equal(quote.children.length,0);
window.configure({...matched,checkedAt:new Date().toISOString()},sms);assert.ok(elements.publicNreNotice.querySelector('strong').textContent.includes('Now verified by text and classification'));
// Exercise the actual banner, both NRE cards and completed T48 text together.
vm.runInContext(definitions+`window.configureBanner=function(c,s,values){
 currentBay={bay_name:'Duck Bay',salinity_min:32.5,salinity_max:null,rainfall_7d_limit:40,river_flow_limit:5};
 state.salinity='33.7';state.rainThreshold=25;
 previous24Total=0;previous3Total=0;previous7Total=19.2;window.riverCurrentFlow=0.7;
 lastRiverData={station_no:'14214',timestamp:new Date(Date.now()-60000).toISOString(),flow:0.7,history:[],threshold_events:[]};
 reopenProgress={status:'COMPLETED AND SUBMITTED TO NRE',started:true,completed:true};
 nreAutoVerification=c;nreSmsReport=s;nreSmsAvailable=true;
 if(values){
  if('rain7' in values)previous7Total=values.rain7;
  if('rain3' in values)previous3Total=values.rain3;
  if('salinity' in values)state.salinity=values.salinity;
  if('river' in values)window.riverCurrentFlow=values.river;
  if('smsAvailable' in values)nreSmsAvailable=values.smsAvailable;
  if('riverData' in values){lastRiverData=values.riverData;window.riverCurrentFlow=values.riverData.flow;}
 }
 updateBayBanner();updateNreVerificationDisplay();
};
window.loadReopenRecords=async function(rows){
 supabase.from=function(){return {
  reset:false,select(){return this;},in(){return this;},order(){return this;},
  eq(name,value){if(value==='RESET AFTER CLOSURE')this.reset=true;return this;},
  limit(){return Promise.resolve({data:this.reset?[]:rows,error:null});}
 };};
 publicReopenCacheAt=0;
 await renderPublicReopen();
};})();`,context);
const currentNow=Date.now();
const currentSms={...openSms,effective_at:new Date(currentNow-3600000).toISOString(),received_at:new Date(currentNow-60000).toISOString()};
const olderCondition={...matched,effectiveFrom:new Date(currentNow-2*3600000).toISOString(),checkedAt:new Date(currentNow-60000).toISOString()};
window.configureBanner(olderCondition,currentSms);
assert.equal(elements.bayBanner.className,'bay-banner open');
assert.match(elements.bayBanner.innerHTML,/DUCK BAY OPEN/);
assert.match(elements.bayBanner.innerHTML,/SHELLMAP SMS — AWAITING MATCHING CLASSIFICATION/);
assert.equal(elements.publicNreBadge.textContent,'OPEN');assert.equal(elements.nreSmsBadge.textContent,'OPEN');
assert.equal(elements.publicNreBadge.style.background,'#fff4d7');
assert.match(elements.publicReopenStatus.textContent,/reopening reported by ShellMAP SMS/);
const currentMatched={...olderCondition,statusLabel:'OPEN',effectiveFrom:currentSms.effective_at,details:'Open without conditions.'};
window.configureBanner(currentMatched,currentSms);
assert.equal(elements.bayBanner.className,'bay-banner open');
assert.ok(!elements.bayBanner.innerHTML.includes('AWAITING MATCHING'));
assert.equal(elements.publicNreBadge.style.background,'#effaf2');
assert.match(elements.publicReopenStatus.textContent,/verified by text and classification/);
for(const values of [{rain7:40},{rain7:NaN},{rain3:25},{salinity:'32.4'},{salinity:''},{river:5},{smsAvailable:false}]){
 window.configureBanner(olderCondition,currentSms,values);
 assert.equal(elements.bayBanner.className,'bay-banner closed',JSON.stringify(values));
}
window.configureBanner(currentMatched,{...currentSms,reported_status:'CLOSED'});
assert.equal(elements.bayBanner.className,'bay-banner closed');
assert.match(elements.publicReopenStatus.textContent,/awaiting official NRE reopening/);
window.configureBanner(currentMatched,{...currentSms,reported_status:'CONDITIONAL',depuration_only:true});
assert.equal(elements.bayBanner.className,'bay-banner closed');
window.configureBanner({...currentMatched,statusLabel:'CLOSED',effectiveFrom:new Date(currentNow-1800000).toISOString()},currentSms);
assert.equal(elements.bayBanner.className,'bay-banner closed');
window.configureBanner({available:false},{...currentSms,effective_at:new Date(currentNow+3600000).toISOString()});
assert.equal(elements.bayBanner.className,'bay-banner closed');
// A historical exceedance latches closure after the flow falls below 5. An old
// opening SMS and the previous completed T48 record cannot reopen the area.
const lastBreach=new Date(currentNow-45*60000).toISOString();
const fallenRiver={station_no:'14214',timestamp:new Date(currentNow-15*60000).toISOString(),flow:4.999692307692308,
 history:[{timestamp:lastBreach,flow:5.013},{timestamp:new Date(currentNow-30*60000).toISOString(),flow:4.999692307692308}],
 threshold_events:[{type:'over',timestamp:new Date(currentNow-60*60000).toISOString(),flow:5.004},{type:'under',timestamp:new Date(currentNow-30*60000).toISOString(),flow:4.999692307692308}]};
window.configureBanner(olderCondition,currentSms,{riverData:fallenRiver});
assert.equal(elements.bayBanner.className,'bay-banner closed');
assert.match(elements.bayBanner.innerHTML,/RIVER FLOW EXCEEDED/);
assert.match(elements.reopeningBannerTitle.textContent,/NEW 48-HOUR CHECK/);
assert.equal(elements.publicReopenBadge.textContent,'NEW CHECK REQUIRED');
assert.equal(elements.publicT0Sal.textContent,'—');
assert.equal(elements.publicNreBadge.textContent,'OPEN'); // Keep the reported NRE evidence accurate.
window.configureBanner(olderCondition,{...currentSms,received_at:new Date(currentNow).toISOString()},{riverData:fallenRiver});
assert.equal(elements.bayBanner.className,'bay-banner closed','fetching or receiving an older effective opening again cannot clear closure');
const afterBreachSms={...currentSms,effective_at:new Date(currentNow-10*60000).toISOString()};
window.configureBanner({...olderCondition,available:false},afterBreachSms,{riverData:fallenRiver});
assert.equal(elements.bayBanner.className,'bay-banner open','a genuinely later official opening can clear the historical river closure');
window.configureBanner(olderCondition,currentSms,{riverData:fallenRiver});
const oldRecordTime=new Date(currentNow-3*86400000).toISOString();
const oldRows=['T0','T24','T48'].map(stage=>({bay_name:'Duck Bay Salinity '+stage,test_date:oldRecordTime.slice(0,10),result:'33.8',notes:JSON.stringify({salinityTime:oldRecordTime}),created_at:oldRecordTime}));
oldRows.push({bay_name:'Duck Bay Salinity Reopening Status',result:'COMPLETED AND SUBMITTED TO NRE',created_at:oldRecordTime});
await window.loadReopenRecords(oldRows);
assert.equal(elements.publicT0Sal.textContent,'—');
assert.equal(elements.publicT2Sal.textContent,'—');
assert.match(elements.publicReopenStatus.textContent,/historical/);
assert.equal(elements.bayBanner.className,'bay-banner closed','refreshing central records cannot restore the previous completed check');
const newT0Time=new Date(currentNow-10*60000).toISOString();
await window.loadReopenRecords([
 {bay_name:'Duck Bay Salinity T0',test_date:newT0Time.slice(0,10),result:'33.9',notes:JSON.stringify({salinityTime:newT0Time}),created_at:newT0Time},
 {bay_name:'Duck Bay Salinity Reopening Status',result:'IN PROGRESS',created_at:newT0Time},
 ...oldRows
]);
assert.equal(elements.publicT0Sal.textContent,'33.9');
assert.equal(elements.publicT1Sal.textContent,'—');
assert.equal(elements.publicReopenBadge.textContent,'IN PROGRESS');
assert.equal(elements.bayBanner.className,'bay-banner closed');
// Exercise the admin's actual save/submission guard without writing records.
const adminHtml=fs.readFileSync(new URL('../admin.html',import.meta.url),'utf8');
const guard=adminHtml.slice(adminHtml.indexOf('var adminRiverData='),adminHtml.indexOf('var reopenInputs='));
let adminFeed=fallenRiver;
const adminContext=vm.createContext({Date,NaN,window:{TOCDuckRiver:{...TOCDuckRiver,read:async()=>adminFeed}}});
vm.runInContext(guard,adminContext);
await assert.rejects(adminContext.validateReopenRiver([{label:'T0',time:oldRecordTime}]),/Previous T48 readings cannot be reused/);
await adminContext.validateReopenRiver([{label:'T0',time:newT0Time}]);
adminFeed={...fallenRiver,flow:5};
await assert.rejects(adminContext.validateReopenRiver([{label:'T0',time:newT0Time}]),/at or above 5.0/);
adminFeed={...fallenRiver,timestamp:new Date(currentNow-2*3600000).toISOString()};
await assert.rejects(adminContext.validateReopenRiver([{label:'T0',time:newT0Time}]),/current river reading/);
// Validate the API's public projection and failure behaviour without sending SMS.
let handler,requested;
const apiContext=vm.createContext({Deno:{env:{get:key=>key==='SUPABASE_URL'?'https://local.invalid':'server-only'},serve:h=>handler=h},URL,Response,AbortSignal,Date,fetch:async(url)=>{requested=new URL(url);return Response.json([sms]);}});
const api=stripTypeScriptTypes(fs.readFileSync(new URL('../supabase/functions/nre-sms-public/index.ts',import.meta.url),'utf8'));
vm.runInContext(api,apiContext);
const response=await handler({method:'GET'});assert.equal(response.status,200);const publicReport=(await response.json()).latest;assert.equal(publicReport.message,undefined);assert.equal(publicReport.sender,undefined);assert.equal(publicReport.depuration_only,true);
assert.equal(requested.searchParams.get('source'),'eq.forwarded_sms');assert.ok(requested.searchParams.get('select').includes('message'));assert.ok(!requested.searchParams.get('select').includes('sender'));
assert.equal((await handler({method:'POST'})).status,405);
console.log('NRE tests passed: opening SMS controls the banner, both cards and T48 completion text; matched classification clears pending qualifier; later restrictions, exceeded/missing environmental inputs and failed SMS checks remain closed; DST, safe rendering and API privacy checks pass.');

