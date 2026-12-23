import {expect,test} from '@playwright/test';
import {mockApi,openAs} from './support/api';
import {LAST,liveAnswer} from './support/live-fixture';

const pages={home:'/',explorer:'/arc?view=explorer',following:'/arc?view=following',finance:'/finance',bridge:'/bridge',ecosystem:'/ecosystem',alerts:'/arc?view=alerts',flow:'/arc?view=flow'};
const sizes={desktop:{width:1440,height:900},phone:{width:375,height:812}};
for(const [name,path] of Object.entries(pages))for(const theme of ['dark','light'] as const)for(const language of ['tr','en'] as const)for(const [device,viewport] of Object.entries(sizes)){
  test(`${name} ${theme} ${language} ${device}`,{tag:'@visual'},async({page})=>{
    await page.setViewportSize(viewport);
    await mockApi(page,{'/onchain/networks/5042/live':liveAnswer(LAST)});
    await openAs(page,path,{language,theme});
    await expect(page.locator('main').first()).toBeVisible();
    await expect(page.locator('.carpan-loading-overlay')).toHaveCount(0);
    await page.waitForLoadState('networkidle');
    await expect(page).toHaveScreenshot(`${name}-${theme}-${language}-${device}.png`,{fullPage:true});
  });
}
