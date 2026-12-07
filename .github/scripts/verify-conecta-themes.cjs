const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=f=>fs.readFileSync(path.join(__dirname,'../..',f),'utf8');
const html=read('Index.html'), scripts=read('Scripts.html'), css=read('Styles.html');
const js=html.match(/<script id="conectaThemeScript">([\s\S]*?)<\/script>/)[1];
assert.match(html,/<body\s+class="dark-mode">/);
assert.match(html,/id="themeToggle".*role="group".*Tema do Conecta/);
assert.ok(!scripts.includes("document.body.classList.add('dark-mode')"));
assert.match(css,/body.dark-mode .app-shell :is\(\.page-head,#page-home \.hero\)\{\s*background:linear-gradient\(115deg,#3f1c5a 0%,#6f2858 72%,#94366d/);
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
