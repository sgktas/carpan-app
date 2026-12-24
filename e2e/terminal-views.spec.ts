import {expect,test,type Page} from '@playwright/test';
import {MEMBER,Refusal,type Answer,type Call} from './support/api';
import {LAST} from './support/live-fixture';
import {count,filterButton,chip as choice,open,rows,said,tidy} from './support/terminal';
import type {SavedView} from '../src/saved-views';

const USDC='0x3600000000000000000000000000000000000000',SWAPS:SavedView={id:'v1',name:'cirBTC takasları',filter:'type=swap&token=cirbtc'};
const OTHER={...MEMBER,user:{...MEMBER.user,id:'user-other'}};
/** An account whose views live as long as the test, the way the server keeps them. */
function account(own:SavedView[]=[],extra:Record<string,Answer>={}){
  const views=[...own],sent:Call[]=[];
  const drop=Object.fromEntries(['v1','v2','new'].map(id=>[`DELETE /arc/views/${id}`,()=>{views.splice(views.findIndex(view=>view.id===id),1);return {ok:true};}]));
  return {views,sent,routes:{'/auth/status':MEMBER,'/arc/following':[],'/arc/views':()=>views,...drop,'POST /arc/views':(call:Call)=>{sent.push(call);const view={id:'new',...call.body as Omit<SavedView,'id'>};views.push(view);return view;},...extra} as Record<string,Answer>};
}
const bar=(page:Page)=>page.getByRole('group',{name:/^(Görünümler|Views)$/}),view=(page:Page,name:string)=>bar(page).getByRole('button',{name,exact:true}),chosen=(page:Page)=>bar(page).locator('[aria-pressed=true]');
const sum=(page:Page)=>page.locator('.tf-sum'),button=(page:Page,name:string)=>sum(page).getByRole('button',{name,exact:true});
const viewCalls=(calls:Call[])=>calls.filter(call=>call.path.startsWith('/arc/views'));
const turkish=/[çğıöşüÇĞİÖŞÜ]/;

test('a guest has the stream and four ready views, and no account is asked for',async({page})=>{
  const {calls,asked}=await open(page);
  await expect(bar(page).getByRole('button')).toHaveText(['Hepsi','Büyük transferler','Başarısızlar','Yeni kontratlar','Köprüden gelenler']);
  await expect(chosen(page)).toHaveText(['Hepsi']);await expect(bar(page).locator('.tv-line')).toHaveCount(0);await expect(sum(page)).toHaveCount(0);await tidy(page);
  expect(viewCalls(calls)).toEqual([]);expect(asked()).toEqual([]);
});

test('each ready view opens its filter in one press and says its name instead of the choices',async({page})=>{
  await open(page);
  for(const [name,link,part] of [['Büyük transferler','type=transfer&token=usdc&min=10000',{kinds:['transfer'],token:USDC,min:'10000'}],['Başarısızlar','result=failed',{result:'failed'}],['Yeni kontratlar','type=create',{kinds:['create']}],['Köprüden gelenler','type=bridge',{kinds:['bridge']}]] as const){
    await view(page,name).click();await expect(page).toHaveURL(new RegExp(`/arc\\?${link}$`));await expect(chosen(page)).toHaveText([name]);
    await expect(sum(page).locator('.tv-name')).toHaveText(name);await expect(said(page)).toHaveText(`${count(part as Parameters<typeof count>[0])} işlem, son 24 saat`);
    await expect(sum(page).locator('.tf-chosen')).toHaveCount(0);await expect(button(page,'Görünümü kaydet')).toHaveCount(0);await expect(button(page,'Görünümü sil')).toHaveCount(0);await tidy(page);
  }
  await view(page,'Hepsi').click();await expect(page).toHaveURL(/\/arc$/);await expect(chosen(page)).toHaveText(['Hepsi']);await expect(sum(page)).toHaveCount(0);
});

test('an old filter link lights the view it equals; any other filter lights none',async({page})=>{
  await open(page,{path:'/arc?min=10000&token=USDC&type=transfer'});await expect(chosen(page)).toHaveText(['Büyük transferler']);
  await button(page,'Temizle').click();await expect(chosen(page)).toHaveText(['Hepsi']);
  await page.goto('/arc?type=transfer&token=usdc&min=5');await expect(sum(page).locator('.tf-chosen')).toContainText('en az 5 USDC');await expect(chosen(page)).toHaveCount(0);await expect(sum(page).locator('.tv-name')).toHaveCount(0);
});

test('a guest who saves is told why it needs an account, and the link is offered instead',async({page})=>{
  const {calls}=await open(page,{path:'/arc?type=swap'});await button(page,'Görünümü kaydet').click();
  await expect(sum(page)).toContainText('Görünüm kaydetmek için giriş gerekir. Bağlantı girişsiz de aynı filtreyi açar.');await expect(button(page,'Bağlantıyı kopyala')).toBeVisible();await tidy(page);
  await button(page,'Vazgeç').click();await expect(said(page)).toBeVisible();await expect(button(page,'Görünümü kaydet')).toBeFocused();
  await button(page,'Görünümü kaydet').click();await button(page,'Giriş yap').click();await expect(page).toHaveURL(/\/login\?next=%2Farc%3Ftype%3Dswap$/);expect(viewCalls(calls)).toEqual([]);
});

test('own views stand after a line; one is saved, opened and deleted',async({page})=>{
  const {views,sent,routes}=account([SWAPS]);await open(page,{path:'/arc?type=approve',routes});
  await expect(bar(page).locator('.tv-line + button')).toHaveText('cirBTC takasları');await button(page,'Görünümü kaydet').click();
  const field=page.getByLabel('Görünüm adı');await expect(field).toBeFocused();await expect(field).toHaveAttribute('maxlength','40');await tidy(page);
  await field.fill('   ');await field.press('Enter');await expect(sum(page).getByRole('alert')).toHaveText('Görünüme bir ad ver.');await expect(field).toHaveAttribute('aria-invalid','true');expect(sent).toEqual([]);
  await field.fill('İzinler');await field.press('Enter');
  await expect(chosen(page)).toHaveText(['İzinler']);await expect(view(page,'İzinler')).toBeFocused();await expect(sum(page).locator('.tv-name')).toHaveText('İzinler');expect(sent.map(call=>call.body)).toEqual([{name:'İzinler',filter:'type=approve'}]);
  await view(page,'cirBTC takasları').click();await expect(page).toHaveURL(/\?type=swap&token=cirbtc$/);await button(page,'Görünümü sil').click();
  await expect(view(page,'cirBTC takasları')).toHaveCount(0);await expect(page).toHaveURL(/\/arc$/);await expect(view(page,'Hepsi')).toBeFocused();await expect(rows(page).first()).toBeVisible();expect(views.map(item=>item.name)).toEqual(['İzinler']);
});

test('the name form closes with Escape, with Vazgeç and when the filter changes',async({page})=>{
  await open(page,{path:'/arc?type=swap',routes:account().routes});const field=page.getByLabel('Görünüm adı'),save=button(page,'Görünümü kaydet');
  await save.click();await page.keyboard.press('Escape');await expect(field).toHaveCount(0);await expect(save).toBeFocused();
  await save.click();await button(page,'Vazgeç').click();await expect(field).toHaveCount(0);
  await save.click();await filterButton(page).click();await choice(page,'Tür',/^Köprü/).click();await expect(field).toHaveCount(0);await expect(save).toBeVisible();
});

test('a view that could not be saved keeps the typed name; one that could not be deleted stays',async({page})=>{
  let refuse=true;const own=account([SWAPS],{'DELETE /arc/views/v1':new Refusal(503,'x')}),post=own.routes['POST /arc/views'] as (call:Call)=>unknown;
  await open(page,{path:'/arc?type=swap',routes:{...own.routes,'POST /arc/views':((call:Call)=>refuse?new Refusal(503,'x'):post(call)) as Answer}});
  await button(page,'Görünümü kaydet').click();const field=page.getByLabel('Görünüm adı');await field.fill('Takaslar');await field.press('Enter');
  await expect(page.getByText('Görünüm kaydedilemedi. Yeniden dene.')).toBeVisible();await expect(field).toHaveValue('Takaslar');refuse=false;await button(page,'Kaydet').click();await expect(chosen(page)).toHaveText(['Takaslar']);
  await view(page,'cirBTC takasları').click();await button(page,'Görünümü sil').click();await expect(page.getByText('Görünüm silinemedi. Yeniden dene.')).toBeVisible();await expect(chosen(page)).toHaveText(['cirBTC takasları']);
});

test('a slow answer does not take the reader back to a filter that was left',async({page})=>{
  const waiting:(()=>void)[]=[],wait=()=>new Promise<void>(done=>waiting.push(done)),own=account([SWAPS]),post=own.routes['POST /arc/views'] as (call:Call)=>unknown,drop=own.routes['DELETE /arc/views/v1'] as ()=>unknown;
  await open(page,{path:'/arc?type=swap',routes:{...own.routes,'POST /arc/views':(async(call:Call)=>{await wait();return post(call);}) as Answer,'DELETE /arc/views/v1':(async()=>{await wait();return drop();}) as Answer}});
  await button(page,'Görünümü kaydet').click();await page.getByLabel('Görünüm adı').fill('Takaslar');await button(page,'Kaydet').click();await expect(button(page,'Kaydet')).toBeDisabled();
  await view(page,'cirBTC takasları').click();await expect(chosen(page)).toHaveText(['cirBTC takasları']);waiting.shift()!();await expect(view(page,'Takaslar')).toBeVisible();await expect(chosen(page)).toHaveText(['cirBTC takasları']);
  await button(page,'Görünümü sil').click();await view(page,'Başarısızlar').click();await expect(chosen(page)).toHaveText(['Başarısızlar']);waiting.shift()!();await expect(view(page,'cirBTC takasları')).toHaveCount(0);await expect(chosen(page)).toHaveText(['Başarısızlar']);await expect(page).toHaveURL(/\?result=failed$/);
});

test('a filter that was saved in another tab turns up instead of being saved twice',async({page})=>{
  const own=account();await open(page,{path:'/arc?type=swap',routes:{...own.routes,'POST /arc/views':(()=>{own.views.push({id:'v2',name:'Öteki sekme',filter:'type=swap'});return new Refusal(409,'Bu filtre zaten bir görünüm.');}) as Answer}});
  await button(page,'Görünümü kaydet').click();await page.getByLabel('Görünüm adı').fill('Takaslar');await button(page,'Kaydet').click();
  await expect(page.getByText('Bu filtre zaten bir görünüm.')).toBeVisible();await expect(chosen(page)).toHaveText(['Öteki sekme']);
});

test('views that cannot be read are said to be missing, and the filter goes on working',async({page})=>{
  let refuse=true;const own=account([SWAPS]);await open(page,{path:'/arc?type=swap',routes:{...own.routes,'/arc/views':(()=>refuse?new Refusal(503,'x'):own.views) as Answer}});
  const note=page.getByRole('alert').filter({hasText:'Kendi görünümlerin şu anda alınamadı.'});await expect(note).toBeVisible();await expect(said(page)).toHaveText(`${count({kinds:['swap']})} işlem, son 24 saat`);await expect(button(page,'Görünümü kaydet')).toHaveCount(0);await tidy(page);
  refuse=false;await note.getByRole('button',{name:'Yeniden dene'}).click();await expect(view(page,'cirBTC takasları')).toBeVisible();await expect(note).toHaveCount(0);await expect(button(page,'Görünümü kaydet')).toBeVisible();
});

test('one account never sees the views of the one before it',async({page})=>{
  let user=MEMBER;const mine={...SWAPS,name:'Benim gizli görünümüm'};
  await open(page,{path:'/arc?type=swap&token=cirbtc',routes:{...account().routes,'/auth/status':()=>user,'/arc/views':()=>user===MEMBER?[mine]:[]}});await expect(chosen(page)).toHaveText([mine.name]);
  user=OTHER;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(page.getByText(mine.name)).toHaveCount(0);await expect(button(page,'Görünümü sil')).toHaveCount(0);await expect(button(page,'Görünümü kaydet')).toBeVisible();
});

test('a view leaves the picked block, and an open filter panel follows the view',async({page})=>{
  await open(page,{path:`/arc?token=0x${'ab'.repeat(20)}`});await filterButton(page).click();const panel=page.locator('.tf-panel');await expect(panel.getByLabel('Token kontrat adresi')).toBeVisible();
  await view(page,'Büyük transferler').click();await expect(panel.getByLabel('Token kontrat adresi')).toHaveCount(0);await expect(choice(page,'Token','USDC')).toHaveAttribute('aria-pressed','true');await expect(panel.getByLabel('En az tutar',{exact:true}).last()).toHaveValue('10.000');
  await page.locator(`.tl-block[data-block="${LAST}"]`).click();await expect(page.locator('.tl-pick')).toBeVisible();await expect(chosen(page)).toHaveCount(0);
  await view(page,'Başarısızlar').click();await expect(page.locator('.tl-pick')).toHaveCount(0);await expect(chosen(page)).toHaveText(['Başarısızlar']);
  // The other tabs have no filter, so they have no views either.
  await page.getByRole('tab',{name:'Bloklar'}).click();await expect(bar(page)).toHaveCount(0);await expect(filterButton(page)).toHaveCount(0);
});

const full=Array.from({length:20},(_,n)=>({id:`f${n}`,name:n===19?'W'.repeat(40):`Görünümüm ${n+1}`,filter:`min=${n+1}`}));
for(const phone of [false,true])for(const language of ['tr','en'] as const)test(`every state of the views fits a ${phone?'phone':'desktop'} in ${language}`,async({page})=>{
  const en=language==='en',say=(tr:string,english:string)=>en?english:tr,own=account([{...SWAPS,name:'cirBTC'}]),read=async()=>{await tidy(page);if(en)expect(await page.locator('.tv-bar').innerText()+(await sum(page).count()?await sum(page).innerText():'')).not.toMatch(turkish);};
  const fits=async()=>{if(phone)for(const box of [...await page.locator('.tv-bar').getByRole('button').all(),...await sum(page).getByRole('button').all(),...await sum(page).getByRole('textbox').all()])expect((await box.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);await read();};
  await open(page,{path:'/arc?type=mint',phone,routes:own.routes,view:{language}});await expect(view(page,'cirBTC')).toBeAttached();await fits();
  // The button of the filter keeps its place beside the row, which moves inside itself.
  await expect(filterButton(page)).toBeInViewport();const at=(await filterButton(page).boundingBox())!;expect(at.x+at.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await button(page,say('Görünümü kaydet','Save view')).click();const field=page.getByLabel(say('Görünüm adı','View name'));await fits();if(phone)expect(await field.evaluate(item=>parseFloat(getComputedStyle(item).fontSize))).toBeGreaterThanOrEqual(16);
  await field.press('Enter');await expect(sum(page).getByRole('alert')).toHaveText(say('Görünüme bir ad ver.','Give the view a name.'));await fits();
  await field.fill('W'.repeat(40));await field.press('Enter');await expect(chosen(page)).toHaveText(['W'.repeat(40)]);await expect(chosen(page)).toBeInViewport();await expect(page.getByText(say('Görünüm kaydedildi','View saved'))).toBeVisible();await fits();
  await button(page,say('Görünümü sil','Delete view')).click();await expect(page.getByText(say('Görünüm silindi','View deleted'))).toBeVisible();await expect(chosen(page)).toHaveText([say('Hepsi','All')]);await expect(chosen(page)).toBeInViewport();await fits();
  await view(page,say('Köprüden gelenler','Bridge arrivals')).click();await expect(chosen(page)).toBeInViewport({ratio:.9});await expect(sum(page).locator('.tv-name')).toHaveText(say('Köprüden gelenler','Bridge arrivals'));await fits();
});
for(const phone of [false,true])for(const language of ['tr','en'] as const)test(`with 20 views saving is closed and says why on a ${phone?'phone':'desktop'} in ${language}`,async({page})=>{
  await open(page,{path:'/arc?type=swap',phone,routes:account(full).routes,view:{language}});const en=language==='en';
  await expect(button(page,en?'Save view':'Görünümü kaydet')).toBeDisabled();await expect(sum(page)).toContainText(en?'At most 20 views are kept. Delete one to save another.':'En çok 20 görünüm saklanır. Yenisi için birini sil.');await tidy(page);
  await view(page,'W'.repeat(40)).click();await expect(chosen(page)).toBeInViewport();await tidy(page);await expect(button(page,en?'Delete view':'Görünümü sil')).toBeEnabled();
});
test('a link opened on a phone shows the pressed view, a ready one and one’s own',async({page})=>{
  await open(page,{path:'/arc?type=bridge',phone:true,routes:account(full).routes});await expect(chosen(page)).toHaveText(['Köprüden gelenler']);await expect(chosen(page)).toBeInViewport({ratio:.9});
  await page.goto('/arc?min=19');await expect(chosen(page)).toHaveText(['Görünümüm 19']);await expect(chosen(page)).toBeInViewport({ratio:.9});await tidy(page);
});
for(const phone of [false,true])test(`the note for a guest and a failed read are in English on a ${phone?'phone':'desktop'}`,async({page})=>{
  await open(page,{path:'/arc?type=swap',phone,view:{language:'en'}});await button(page,'Save view').click();await expect(sum(page)).toContainText('Saving a view needs an account. The link opens the same filter without one.');expect(await sum(page).innerText()).not.toMatch(turkish);await tidy(page);
  await page.unrouteAll();await open(page,{path:'/arc?type=swap',phone,routes:{...account().routes,'/arc/views':new Refusal(503,'x')},view:{language:'en'}});await expect(page.getByRole('alert').filter({hasText:'Your own views could not be read right now.'})).toBeVisible();await tidy(page);
});
