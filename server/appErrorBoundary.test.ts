import {expect,test} from 'bun:test';
import {readdirSync,readFileSync} from 'node:fs';
import {AppErrorBoundary} from '../src/components/AppErrorBoundary';
import terminal from '../src/i18n/terminal-en.json';

test('a crash is kept until the route changes, then the next page renders',()=>{
  const crashed={...AppErrorBoundary.getDerivedStateFromError(new Error('bug')),resetKey:'/arc?view=flow'};
  expect(crashed.failure?.error).toBeInstanceOf(Error);
  expect(AppErrorBoundary.getDerivedStateFromProps({resetKey:'/arc?view=flow'},crashed)).toBeNull();
  expect(AppErrorBoundary.getDerivedStateFromProps({resetKey:'/finance'},crashed)).toEqual({failure:null,resetKey:'/finance'});
});

test('throwing a falsy value is still a crash',()=>{
  expect(AppErrorBoundary.getDerivedStateFromError(undefined).failure).not.toBeNull();
});

test('error screen and release label are translated',()=>{
  const dictionary=terminal as Record<string,string>;
  for(const key of ['Bu ekran açılamadı.','Sayfada beklenmeyen bir hata oluştu. Menüden başka bir bölüme geçebilir ya da yeniden deneyebilirsin.','Sayfanın dosyaları yüklenemedi. Bağlantın kopmuş ya da site güncellenmiş olabilir; yeniden denediğinde sayfa yenilenir.','Sürüm {0} · {1}'])expect(dictionary[key]).toBeTruthy();
});

test('Arc Studio preview instrumentation is not part of the client source',()=>{
  const files=(readdirSync('src',{recursive:true}) as string[]).filter(f=>/\.(tsx?|css)$/.test(f));
  expect(files.length).toBeGreaterThan(50);
  for(const file of files){const source=readFileSync(`src/${file}`,'utf8');expect(/studio-trace|studio-console|__studio|registerChain|['"]\.\/(tracing|console-capture)['"]/.test(source)?file:null).toBeNull();}
});

// The plain address is the city, a page outside this app.
test('the way out of a crashed page leads to the Terminal',()=>{
  const source=readFileSync('src/components/PageErrorBoundary.tsx','utf8');expect(source).toContain('<Link to="/arc"');expect(source).toContain('<a href="/arc">');expect(source).not.toMatch(/(?:to|href)="\/"/);
});
