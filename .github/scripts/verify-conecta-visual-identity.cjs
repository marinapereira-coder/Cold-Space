'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
let authed=false;function auth(){if(!authed)throw Error('Acesso negado');}
const ctx=vm.createContext({getCurrentAuthContext_:auth,getStoreAuthContext_:auth});
vm.runInContext(read('HomePanelVisuals.js'),ctx);vm.runInContext(read('HomeDecorativeVisuals.js'),ctx);
const kinds=['panel-operacoes','panel-rh','panel-qualidade','panel-manutencao','panel-treinamento','panel-marketing','panel-financeiro','panel-promocoes','delivery','campanhas'];
for(const k of kinds)assert.throws(()=>ctx.getConectaDecorativeVisual(k),/Acesso negado/);
authed=true;
const seen=new Set();
for(const k of kinds){let a=ctx.getConectaDecorativeVisual(k),b=ctx.getStoreConectaDecorativeVisual('authorized',k);assert.equal(a.kind,k);assert.equal(a.dataUri,b.dataUri);const bytes=Buffer.from(a.dataUri.split(',')[1],'base64');assert.equal(bytes.toString('ascii',8,12),'WEBP');const hash=crypto.createHash('sha256').update(bytes).digest('hex');assert(!seen.has(hash),'Fotos distintas');seen.add(hash);}
assert.throws(()=>ctx.getConectaDecorativeVisual('unknown'),/Imagem não disponível/);
const html=read('Index.html'),scripts=read('Scripts.html'),css=read('Styles.html');
assert(html.includes('conecta-heart-mark')&&html.includes('conectaDepartmentPhoto'));
assert(scripts.includes("'panel-'+centralDepartmentForPage_(item[0])"),'Fotos dos demais painéis preservadas');
assert(html.includes('id="conectaDeliveryPhoto" class="conecta-delivery-photo"')&&scripts.includes("scheduleConectaDecorativeVisual_('delivery')"),'A capa Delivery original continua carregada pela fonte autenticada');
assert(html.includes('class="conecta-delivery-workspace"')&&scripts.includes('conecta-delivery-menu-item'),'Os cartões Delivery tornaram-se menus de ícone e título, sem foto repetida');
assert(css.includes('.conecta-panel-photo[hidden]')&&css.includes('.conecta-department-photo'));
assert(!html.includes('data:image/webp;base64,'));
console.log('OK — coração Conecta, 8 fotos originais de painéis e fotos legadas distintas, autenticação e carregamento tardio.');
