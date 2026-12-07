const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=f=>fs.readFileSync(path.join(__dirname,'../..',f),'utf8');
const html=read('Index.html'), scripts=read('Scripts.html'), css=read('Styles.html');
const js=html.match(/<script id="conectaThemeScript">([\s\S]*?)<\/script>/)[1];
assert.match(html,/<body\s+class="dark-mode">/);
assert.match(html,/id="themeToggle".*role="group".*Tema do Conecta/);
assert.ok(!scripts.includes("document.body.classList.add('dark-mode')"));
const theme=css.split('/* BR-073')[1];
assert.ok(!theme.includes('#3f1c5a')&&!theme.includes('#94366d')&&!theme.includes('#392645'));
assert.ok(theme.includes('background:#292f39;color:#f3ede0;border-color:#c5a46a'));
assert.ok(css.includes('--paper:#191c21'));
assert.match(css,/--cream:#f8f5f0/);assert.match(css,/--brown:#65483c/);
function setup(saved,stopStorage=false){
 let dark=true, stored=saved, ready;
 const buttons=['light','dark'].map(key=>({
  state:'',handler:null,getAttribute:()=>key,
  setAttribute(name,state){assert.equal(name,'aria-pressed');this.state=state;},
  addEventListener(name,h){assert.equal(name,'click');this.handler=h;}
 }));
 const ctx={window:{localStorage:{
  getItem(k){assert.equal(k,'conecta-theme-v2');if(stopStorage)throw Error('blocked');return saved;},
  setItem(k,v){assert.equal(k,'conecta-theme-v2');if(stopStorage)throw Error('blocked');stored=v;}
 }},document:{
  body:{classList:{toggle(n,v){assert.equal(n,'dark-mode');dark=v;}}},
  querySelectorAll(){return buttons;},addEventListener(n,h){assert.equal(n,'DOMContentLoaded');ready=h;}
 }};
 vm.runInNewContext(js,ctx);ready();
 return {dark:()=>dark,buttons,stored:()=>stored};
}
let c=setup(undefined);
assert.equal(c.dark(),true);
assert.deepEqual(c.buttons.map(x=>x.state),['false','true']);
c.buttons[0].handler();
assert.equal(c.dark(),false);assert.equal(c.stored(),'light');
assert.deepEqual(c.buttons.map(x=>x.state),['true','false']);
c=setup(c.stored());assert.equal(c.dark(),false);
c.buttons[1].handler();assert.equal(c.dark(),true);assert.equal(c.stored(),'dark');
c=setup('light',true);assert.equal(c.dark(),true);c.buttons[0].handler();assert.equal(c.dark(),false);
assert.ok(read('docs/BANCO_DE_REGRAS_BACIO_CONECTA.md').includes('BR-073'));
console.log('OK — dois temas, padrão escuro, paleta clara original, seleção acessível e armazenamento opcional.');

const prisma=css.split('/* BR-074')[1];
assert.ok(prisma.includes('--cream:#fcf7f2;--cream2:#f3e8dd;--paper:#ffffff'));
assert.match(prisma,/body:not\(\.dark-mode\) \.app-shell \.sidebar\{\s*background:#4f2b1f;color:#fff8f0/);
assert.match(prisma,/body:not\(\.dark-mode\) \.app-shell \.topbar\{\s*background:#ffffff;color:#4f2b1f/);
assert.ok(prisma.includes('background:#80513a;color:#fff'));
assert.ok(css.includes('body:not(.dark-mode) .app-shell .main{background-color:var(--cream)}'));
assert.ok(!/font-(size|family|weight)|font:/.test(prisma));
assert.ok(read('docs/BANCO_DE_REGRAS_BACIO_CONECTA.md').includes('BR-074'));
console.log('OK — paleta Prisma restrita ao modo claro, sem trocar tipografia.');
