import {expect,test,type Page} from '@playwright/test';
import {MEMBER,mockApi,openAs} from './support/api';

const request={reference:'CRP-TEST-1',recipient:'0x2222222222222222222222222222222222222222',expectedRaw6:'125500000',remainingRaw18:'125500000000000000000',paymentState:'open',chainId:5042,token:'0x3600000000000000000000000000000000000000',decimals:6};
const MAIN=['Terminal','Finans','Ecosystem','Köprü'];
/** Address → the section that must be marked, or null for pages outside the four sections. */
const pages:Record<string,string|null>={'/':'Terminal','/arc?view=explorer':'Terminal','/arc?view=alerts':'Terminal','/arc/addresses/0x3333333333333333333333333333333333333333':'Terminal','/finance':'Finans','/finance/collections':'Finans','/finance/invoices':'Finans','/pay/test-token':'Finans','/ecosystem':'Ecosystem','/projects':'Ecosystem','/bridge':'Köprü','/developers':null,'/settings':null};
const main=(page:Page)=>page.getByRole('navigation',{name:'Ana menü'}).filter({visible:true});
const open=async(page:Page,path:string,options={})=>{await mockApi(page,{'/finance/pay/test-token':request,...(path==='/projects'?{'/auth/status':MEMBER}:{})});await openAs(page,path,options);await expect(page.locator('main').first()).toBeVisible();};
const sideways=(page:Page)=>page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);

for(const [path,section] of Object.entries(pages))test(`the four sections stand on ${path}, and nothing scrolls sideways on a phone`,async({page})=>{
  await open(page,path);
  await expect(main(page).getByRole('link')).toHaveText(MAIN);
  const marked=main(page).locator('[aria-current=page]');
  if(section)await expect(marked).toHaveText([section]);else await expect(marked).toHaveCount(0);
  await page.setViewportSize({width:375,height:812});await page.waitForLoadState('networkidle');
  expect(await sideways(page)).toBe(0);
  // A payer has one thing to do, so the payment page carries no bottom bar.
  await expect(main(page)).toHaveCount(path.startsWith('/pay/')?0:1);
});

test('each section shows its own links in the second row',async({page})=>{
  const row=(name:string)=>page.getByRole('navigation',{name}).getByRole('link');
  await open(page,'/');await expect(row('Terminal modülleri')).toHaveText(['Canlı','Keşfet','İzleme']);
  await page.getByRole('navigation',{name:'Terminal modülleri'}).getByRole('link',{name:'Keşfet'}).click();
  await expect(row('Terminal modülleri')).toHaveText(['Canlı','Keşfet','İzleme','Gezgin','Token','Kontratlar','Doğrulananlar','Akış haritası']);
  await expect(page.getByRole('navigation',{name:'Terminal modülleri'}).locator('[aria-current=page]')).toHaveText('Gezgin');
  await main(page).getByRole('link',{name:'Finans'}).click();await expect(row('Finans modülleri')).toHaveText(['Finans paneli','Tahsilatlar','USDC köprüsü']);
  await main(page).getByRole('link',{name:'Ecosystem'}).click();await expect(row('Ekosistem modülleri')).toHaveText(['Ecosystem','Referans merkezi','Kartlarım','Proje yönetimi']);
});

test('the API page opens from the settings menu',async({page})=>{
  await open(page,'/');await page.getByRole('button',{name:'Ayarlar menüsü'}).click();
  await page.getByRole('navigation',{name:'Ayarlar menüsü'}).getByRole('link',{name:'API'}).click();
  await expect(page).toHaveURL(/\/developers$/);
});

test('the menu is walked with the keyboard and shows where the focus is',async({page})=>{
  await open(page,'/bridge');
  await main(page).getByRole('link',{name:'Terminal'}).focus();
  for(const name of ['Finans','Ecosystem','Köprü']){await page.keyboard.press('Tab');await expect(main(page).getByRole('link',{name})).toBeFocused();}
  expect(await page.evaluate(()=>getComputedStyle(document.activeElement!).outlineStyle)).toBe('solid');
  await page.keyboard.press('Shift+Tab');await page.keyboard.press('Enter');await expect(page).toHaveURL(/\/ecosystem$/);
});

test('"/" and Ctrl+K open the search window, Escape returns the focus',async({page})=>{
  await open(page,'/bridge');
  const dialog=page.getByRole('dialog',{name:'Komut paleti'}),input=dialog.getByRole('combobox',{name:'Terminal araması'});
  await page.keyboard.press('/');await expect(input).toBeFocused();await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);
  await page.keyboard.press('Control+k');await expect(input).toBeFocused();await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);
  const field=page.getByRole('button',{name:'Komut paleti'});await field.click();await expect(input).toBeFocused();await page.keyboard.press('Escape');await expect(field).toBeFocused();
});

test('the system theme follows the device, a chosen theme does not',async({page})=>{
  await page.emulateMedia({colorScheme:'light'});await open(page,'/');
  const theme=()=>page.evaluate(()=>document.documentElement.dataset.theme);
  expect(await theme()).toBe('dark');
  await page.getByRole('button',{name:'Ayarlar menüsü'}).click();
  await page.getByRole('group',{name:'Görünüm'}).getByRole('button',{name:'Sistem'}).click();
  await expect.poll(theme).toBe('light');
  await page.emulateMedia({colorScheme:'dark'});await expect.poll(theme).toBe('dark');
  await page.emulateMedia({colorScheme:'light'});await expect.poll(theme).toBe('light');
  expect(await page.evaluate(()=>localStorage.getItem('carpan.theme'))).toBe('system');
  // The first line of the page applies the same rule, before the application starts.
  await page.route('**/assets/**',route=>route.abort());await page.reload();expect(await theme()).toBe('light');
  await page.evaluate(()=>localStorage.removeItem('carpan.theme'));await page.reload();expect(await theme()).toBe('dark');
});

test('Geist draws the menu, Turkish letters included',async({page})=>{
  await open(page,'/');await page.waitForLoadState('networkidle');
  const loaded=await page.evaluate(async()=>{await document.fonts.load('500 14px "Geist Variable"','ğşıİ');return [...document.fonts].filter(face=>face.family.includes('Geist')&&face.status==='loaded').length;});
  expect(loaded).toBe(2);
  expect(await main(page).evaluate(item=>getComputedStyle(item).fontFamily)).toContain('Geist');
});

test.describe('on a phone',()=>{
  test.use({viewport:{width:375,height:812}});
  test('the bottom bar holds the sections in thumb-sized targets and covers no content',async({page})=>{
    await open(page,'/ecosystem');await page.waitForLoadState('networkidle');
    const links=main(page).getByRole('link');await expect(links).toHaveCount(4);
    for(const link of await links.all()){const box=(await link.boundingBox())!;expect(box.height).toBeGreaterThanOrEqual(44);expect(box.width).toBeGreaterThanOrEqual(44);}
    const bar=(await main(page).boundingBox())!;expect(Math.round(bar.y+bar.height)).toBe(812);
    await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
    const last=await page.locator('footer').last().evaluate(item=>item.getBoundingClientRect().bottom);expect(last).toBeLessThanOrEqual(bar.y+1);
  });
  test('search opens from the top',async({page})=>{
    await open(page,'/bridge');await page.getByRole('button',{name:'Komut paleti'}).click();await expect(page.getByRole('dialog',{name:'Komut paleti'})).toBeVisible();
  });
});
