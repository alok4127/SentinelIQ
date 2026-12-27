import { chromium, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdir } from 'node:fs/promises';

const origin = process.argv[2];
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) || new URL(origin).origin !== origin)
  throw new Error('Expected the disposable Compose console');
await mkdir('test-results/live', { recursive: true });
const browser = await chromium.launch(process.env.CHROME_CHANNEL ? {channel:process.env.CHROME_CHANNEL} : {});
try {
  for (const [width,height] of [[320,780],[390,844],[768,1024],[1024,800],[1280,800],[1440,900],[1920,1080]]) {
    for (const theme of ['light','dark']) {
      const context = await browser.newContext({viewport:{width,height},reducedMotion:'reduce'});
      const page = await context.newPage();
      await page.route('**/*', r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
      await page.addInitScript(t => localStorage.setItem('sentineliq_theme',t),theme);
      const response = page.waitForResponse(r => r.url().startsWith(origin+'/api/analytics/overview') && r.ok());
      await page.goto(origin+'/dashboard?window=15m',{waitUntil:'domcontentloaded'});
      expect((await (await response).json()).latencySamples).toBeGreaterThan(0);
      await expect(page.getByText('Stream connected',{exact:true}).first()).toBeVisible({timeout:15000});
      await expect(page.locator('.recharts-bar-rectangle').first()).toBeAttached();
      await expect(page.locator('#root .bg-canvas').first()).toHaveCSS('background-color',
        theme==='light' ? 'rgb(245, 241, 231)' : 'rgb(25, 21, 22)');
      expect(await page.locator('main').evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
      const panels = await page.locator('.telemetry-panel').evaluateAll(nodes =>
        nodes.map(node => {const r=node.getBoundingClientRect(); return [r.left,r.right,r.top,r.height]}));
      expect(panels).toHaveLength(2);
      for(const [left,right,,h] of panels) {
        expect(left).toBeGreaterThanOrEqual(0);
        expect(right).toBeLessThanOrEqual(width+1);
        expect(h).toBeGreaterThan(40);
      }
      if(width===390) expect(panels[1][2]).toBeGreaterThan(panels[0][2]);
      if(width>=1280) expect(panels[0][2]).toEqual(panels[1][2]);
      await page.screenshot({path:'test-results/live/'+theme+'-'+width+'.png',animations:'disabled'});
      if(width<768) await page.getByLabel('Open navigation menu').click();
      const nav=page.getByRole('navigation');
      await expect(nav.locator('..')).toHaveCSS('background-color',theme==='light' ? 'rgb(238, 232, 219)' : 'rgb(35, 26, 27)');
      const current=nav.getByRole('link',{name:'Overview'});
      await expect(current).toHaveAttribute('aria-current','page');
      if(width<768) {
        await page.keyboard.press('Escape');
        await expect(nav).toBeHidden();
      } else {
        await page.getByLabel('Collapse sidebar').focus();
        await page.keyboard.press('Enter');
        await page.keyboard.press('Tab');
        await expect(current).toBeFocused();
        await expect(current).toHaveCSS('outline-style','solid');
      }
      if(width===1280) {
        const slider=page.getByRole('slider',{name:'Inspect interval'});
        await slider.focus();
        await page.keyboard.press('Home');
        await page.keyboard.press('ArrowRight');
        await expect(slider).toHaveValue('1');
        await expect(page.getByText('Pinned interval')).toBeVisible();
        await page.getByRole('button',{name:'Back to live'}).click();
        await page.getByRole('button',{name:'Pause charts'}).click();
        const chart=page.locator('.telemetry-plot .recharts-surface').first();
        await chart.scrollIntoViewIfNeeded();
        await chart.focus();
        await page.keyboard.press('ArrowRight');
        if (await page.locator('.telemetry-plot .recharts-surface').count() === 2) {
          const labels = page.locator('.telemetry-panel .recharts-tooltip-wrapper:visible .recharts-tooltip-label');
          await expect(labels).toHaveCount(2);
          expect(await labels.first().textContent()).toEqual(await labels.last().textContent());
        }
        await page.locator('.interval-table summary').focus();
        await page.keyboard.press('Enter');
        await expect(page.locator('.interval-table tbody tr')).toHaveCount(15);
        await page.keyboard.press('Enter');
        await page.getByRole('button',{name:'Resume charts'}).click();
        const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
        expect(result.violations.map(v=>[v.id,v.nodes.map(n=>n.target)])).toEqual([]);
      }
      await context.close();
    }
  }
} finally {
  await browser.close();
}
