import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { matchesProductFilters, compareProductPrices } from '../catalog-tools.mjs';

const source = fs.readFileSync(new URL('../script.js', import.meta.url), 'utf8');
const between = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));

test('returning from checkout preserves delivery while waiting for live inventory', () => {
  const selectors = new Map();
  const element = selector => {
    if (!selectors.has(selector)) selectors.set(selector, { value:'', textContent:'', disabled:false, checked:false, hidden:false,
      innerHTML:'', replaceChildren(){}, querySelector(){return element('discount');}, closest(){return {classList:{add(){}}};} });
    return selectors.get(selector);
  };
  const service = {carrier:'Loggi',description:'Loggi',price:0,carrierCode:'LOG',freeShipping:true};
  const stored = JSON.stringify({cep:'01001000',service});
  let cleared = 0;
  let rendered = [];
  const context = vm.createContext({document:{querySelectorAll:()=>[]},window:{ChiRhoCpadReady:true},
    testCartDialog:{querySelector:element},formatCurrency:value=>String(value),formatPostcode:value=>value,
    sessionStorage:{getItem:()=>stored},
    clearCartShipping:()=>{cleared++;},saveTestCart(){},renderPickupBeforePostcode(){},
    withPickupOption:services=>services,
    renderShippingServices:(container,services)=>{rendered=services;},
    getProductCartAvailability:()=>({available:true}),clampProductCartQuantity:(p,q)=>q,
    getTestCartProduct:()=>({slug:'bible',preco:352,estoque:5,nome:'Bíblia',imagem:'bible.webp',categoria:'Bíblias'}),
    getProductStatus:()=> 'R$ 352,00',service
  });
  vm.runInContext(`let inventoryHydrated=false,testCartSubtotal=0,testCartDiscount=0;
    let selectedCartShipping=service,selectedCartPostcode='01001000';
    let testCart=[{slug:'bible',quantity:1}];
    const catalogProducts=[{slug:'bible',preco:352,estoque:5,nome:'Bíblia',imagem:'bible.webp',categoria:'Bíblias'}];
    ${between('const renderCartTotals =', 'const selectCartShipping =')}
    ${between('const renderTestCart =', 'const openTestCart =')}
    globalThis.draw=()=>renderTestCart({pruneUnavailable:false});
    globalThis.hydrate=()=>{inventoryHydrated=true;};
    globalThis.delivery=()=>selectedCartShipping;`, context);
  context.draw();
  assert.equal(cleared,0);
  assert.equal(context.delivery(),service);
  assert.equal(element('[data-cart-checkout]').disabled,true);
  context.hydrate(); context.draw();
  assert.equal(cleared,0);
  assert.equal(element('#test-cart-postcode').value,'01001000');
  assert.equal(rendered[0],service);
  assert.equal(element('.shipping-option input[type="radio"]').checked,true);
  assert.equal(element('[data-cart-checkout]').disabled,false);
});

test('delivery restore rejects another cart or a quote older than fifteen minutes', () => {
  let stored;
  const context=vm.createContext({sessionStorage:{getItem:()=>JSON.stringify(stored)},onlyDigits:x=>String(x||'').replace(/\D/g,''),Date});
  vm.runInContext(`const TEST_CART_SHIPPING_STORAGE_KEY='shipping';let testCart=[{slug:'bible',quantity:1}];
    ${between('const cartDeliverySignature =', 'const loadTestCartShipping =')}
    ${between('const loadTestCartShipping =', 'const testCartDialog =')}
    globalThis.restore=loadTestCartShipping;globalThis.signature=cartDeliverySignature;`,context);
  stored={cep:'01001000',service:{carrier:'Loggi',description:'Loggi',price:0},savedAt:Date.now(),cartSignature:context.signature()};
  assert.equal(context.restore().cep,'01001000');
  stored.cartSignature='another-cart';assert.equal(context.restore(),null);
  stored.cartSignature=context.signature();stored.savedAt=Date.now()-16*60*1000;assert.equal(context.restore(),null);
});

test('a slower old freight response cannot replace the quote for an edited cart', async () => {
  const pending=[];const rendered=[];const status={textContent:''};const postcode={value:'01001-000'};const button={disabled:false};
  const context=vm.createContext({
    testCartDialog:{querySelector:s=>s==='#test-cart-postcode'?postcode:s==='[data-cart-shipping-calculate]'?button:s==='[data-cart-shipping-status]'?status:{replaceChildren(){}}},
    onlyDigits:x=>String(x||'').replace(/\D/g,''),rememberPostcode(){},renderCartTotals(){},
    renderShippingServices:(el,services)=>rendered.push(services),withPickupOption:s=>s,selectCartShipping(){},renderPickupBeforePostcode(){},
    requestShippingQuote:()=>new Promise(resolve=>pending.push(resolve))
  });
  vm.runInContext(`let cartShippingRequest=0;let testCart=[{slug:'bible',quantity:1}];
    const clearCartShipping=()=>{cartShippingRequest++;};
    ${between('const cartDeliverySignature =', 'const loadTestCartShipping =')}
    ${between('const calculateCartShipping =', 'const saveTestCart =')}
    globalThis.calculate=calculateCartShipping;globalThis.changeCart=()=>{testCart[0].quantity=2;clearCartShipping();};`,context);
  const old=context.calculate();context.changeCart();const current=context.calculate();
  pending[0]({services:[{description:'old'}]});await old;assert.equal(rendered.length,0);assert.equal(button.disabled,true);
  pending[1]({services:[{description:'current'}]});await current;
  assert.equal(rendered.length,1);assert.equal(rendered[0][0].description,'current');assert.equal(button.disabled,false);
});

test('publisher, price limits and ordering combine without changing commercial values', () => {
  const products=[{slug:'a',editora:'CPAD',preco:199.9},{slug:'b',editora:'CPAD',preco:79.9},{slug:'c',editora:'CPP',preco:69.9}];
  const before=JSON.stringify(products);
  const visible=products.filter(p=>matchesProductFilters(p,{publisher:'CPAD',minimum:'70',maximum:'200'})).sort((a,b)=>compareProductPrices(a,b,'price-asc'));
  assert.deepEqual(visible.map(p=>p.slug),['b','a']);
  assert.equal(JSON.stringify(products),before);
  assert.equal(matchesProductFilters(products[0],{maximum:'100'}),false);
});
