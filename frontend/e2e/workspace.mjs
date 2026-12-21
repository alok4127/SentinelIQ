import { chromium } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {mkdir,writeFile} from 'node:fs/promises';
const origin=process.argv[2];
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw Error('Use an isolated loopback fixture');
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||'chrome'});
const out='test-results/workspace';
await mkdir(out,{recursive:true});
const results=[], issues=[], errors=[];
try {
const incident=(await (await fetch(origin+'/api/incidents?active=true')).json()).content.find(i=>i.affectedServices.length>1);
if (!incident) throw Error('Run the checkout cascade in the isolated fixture first');
const detail=await (await fetch(origin+'/api/incidents/'+incident.id)).json();
const routes=['dashboard?window=15m','incidents?status=ACTIVE','incidents/'+incident.id,'services','services/payment-service','analytics','simulator','events','anomalies','topology?service=payment-service','system-health','settings','events?id='+detail.relatedEvents[0].eventId,'anomalies?id='+detail.relatedAnomalies[0].id];
for(const theme of ['light','dark']) {
 const context=await browser.newContext({reducedMotion:'reduce',viewport:{width:1280,height:860}});
 const page=await context.newPage();
 await page.addInitScript(t=>localStorage.setItem('sentineliq_theme',t),theme);
 await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error'||m.type()==='warning') errors.push([page.url(),m.text().slice(0,240)])});
 for(const [n,route] of routes.entries()){
  const start=Date.now();
  await page.goto(origin+'/'+route,{waitUntil:'domcontentloaded'});
  await page.locator(n>=12?'dialog[open] pre':'main h1').first().waitFor({timeout:10000});
  await page.evaluate(()=>document.fonts.ready);
  await page.waitForTimeout(350);
  const load=Date.now()-start;
  for(const width of [1440,1280,1024,768,390,320]){
   await page.setViewportSize({width,height:width<500?844:900});
   await page.waitForTimeout(250);
   const info=await page.evaluate(()=>{
     const main=document.querySelector('main');
     return {overflow:main.scrollWidth-main.clientWidth, clipped:[...document.querySelectorAll('main *,header *')].filter(el=>el instanceof HTMLElement && el.clientWidth>10 && el.scrollWidth>el.clientWidth+3 && getComputedStyle(el).overflowX==='visible' && !el.closest('table,svg')).slice(0,4).map(el=>el.tagName+'.'+el.className.slice(0,45))};
   });
   results.push({theme,n,width,load,...info});
   if(info.overflow>1||info.clipped.length)console.log('layout',theme,n,width,info);
   await page.screenshot({path:out+'/'+theme+'-'+n+'-'+width+'.png',animations:'disabled'});
   if(width===1280 || width===390){
    const axe=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
    for(const v of axe.violations) {
      issues.push({theme,n,width,id:v.id,nodes:v.nodes.map(a=>[a.target,a.failureSummary])});
      console.log('axe',theme,n,v.id,v.nodes.length,v.nodes[0].target);
    }
   }
  }
 }
 await context.close();
}
}finally{
 await browser.close();
 await writeFile(out+'/review.json', JSON.stringify({results,issues,errors},null,2));
 console.log('screens',results.length,'issues',issues.length,'errors',errors.length,errors.slice(0,3));
}
if(errors.length||issues.length||results.some(r=>r.overflow>1))process.exitCode=1;
