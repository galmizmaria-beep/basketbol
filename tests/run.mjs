import {Blob} from 'node:buffer';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {environment} from './test-dom.mjs';
export async function runTests(){
  const root=new URL('../',import.meta.url);let passed=0;
  const source=await readFile(new URL('src/math.js',root),'utf8')+'\n'+await readFile(new URL('src/core.js',root),'utf8');const game=await readFile(new URL('src/game.js',root),'utf8');
  const ctx=vm.createContext({module:{exports:{}},console});vm.runInContext(source+';this.M=BasketballMath',ctx);const B=ctx.module.exports,M=ctx.M;
  const test=(name,fn)=>{try{fn();passed++}catch(err){err.message=name+': '+err.message;throw err}};
  test('Single answer',()=>{const q=B.question();assert(B.check(q,q.options[0].id));assert(!B.check(q,q.options[1].id))});
  test('Multiple exact set, independent of order',()=>{const q=B.question('multiple');q.options[1].correct=true;assert(B.check(q,[q.options[1].id,q.options[0].id]));assert(!B.check(q,[q.options[0].id]));assert(!B.check(q,q.options.map(o=>o.id)))});
  test('Text alternatives, spaces and case',()=>{const q=B.question('text');q.answers=['Hello world','привет'];assert(B.check(q,' HELLO   world '));assert(B.check(q,'Привет'));q.caseSensitive=true;assert(!B.check(q,'HELLO world'))});
  test('Numeric tolerance excludes empty and invalid input',()=>{const q=B.question('text');q.answers=['10'];q.tolerance=.5;assert(B.check(q,'10.4'));assert(!B.check(q,'10.6'));assert(!B.check(q,''));assert(!B.check(q,'abc'))});
  test('Oral and stable order IDs',()=>{const q=B.question('order');assert(B.check(q,q.options.map(o=>o.id)));assert(!B.check(q,[...q.options].reverse().map(o=>o.id)));assert(B.check(B.question('oral'),true));assert(!B.check(B.question('oral'),false))});
  test('Valid defaults and JSON round trip',()=>{const p=B.defaults();assert.equal(B.validate(p).length,0);assert.equal(JSON.stringify(B.load(JSON.parse(JSON.stringify(p)))),JSON.stringify(p))});
  test('Invalid questions rejected by validation',()=>{const p=B.defaults();p.questions[0].options[1].correct=true;assert(B.validate(p).length>0);p.questions=[];assert(B.validate(p).length>0)});
  test('Executable or external media rejected',()=>{const p=B.defaults();p.assets.bad={data:'data:image/svg+xml;base64,PHN2Zz4='};assert.throws(()=>B.load(p));p.assets.bad={data:'https://example.test/x.png'};assert.throws(()=>B.load(p));assert.throws(()=>B.load({schemaVersion:99}))});
  test('GIF preservation and pruning',()=>{const p=B.defaults();p.assets.gif={name:'a.gif',type:'image/gif',data:'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==',size:34,originalSize:34};p.player.idle='gif';p.assets.unused={...p.assets.gif};const c=B.compact(p);assert.equal(Object.keys(c.assets).join(','),'gif');assert.equal(B.load(c).assets.gif.data,p.assets.gif.data)});
  test('HTML escaping',()=>assert.equal(B.escape('</script><img onerror="x">'),'&lt;/script&gt;&lt;img onerror=&quot;x&quot;&gt;'));
  function mount(p){const dom=environment();const context=vm.createContext(dom.env);vm.runInContext(source+'\n'+game+'\nthis.app=mountBasketball(document.body,JSON.parse('+JSON.stringify(JSON.stringify(p))+'));',context);return {...dom,context,app:context.app}}
  test('Win, score, bonus and replay',()=>{const p=B.defaults();p.titleScreen.enabled=false;p.audio.effects=false;p.scoring.bonusEvery=1;p.questions=[p.questions[0]];const dom=mount(p);let input=dom.document.body.querySelectorAll('input').find(i=>i.value===p.questions[0].options[0].id);input.checked=true;input.checked=true;input.onchange();dom.document.body.querySelector('.answer-form').querySelectorAll('button').at(-1).click();dom.advanceFrames();assert.equal(dom.document.body.querySelector('.game-feedback').textContent.includes('Верно'),true);dom.document.body.querySelector('.game-feedback').querySelector('button').click();assert.match(dom.document.body.textContent,/Отличная игра/);assert.match(dom.document.body.textContent,/Очки: 20/);dom.document.body.querySelector('.game-cover').querySelector('button').click();assert.match(dom.document.body.querySelector('.game-hud').textContent,/★ 0/);dom.app.destroy();assert.equal(dom.timers.size,0)});
  test('Wrong answer loses a life and defeats at zero',()=>{const p=B.defaults();p.titleScreen.enabled=false;p.audio.effects=false;p.scoring.lives=1;const dom=mount(p);const inputs=dom.document.body.querySelectorAll('input');const wrong=inputs.find(i=>i.value!==p.questions[0].options[0].id);wrong.checked=true;wrong.onchange();dom.document.body.querySelector('.answer-form').querySelectorAll('button').at(-1).click();dom.advanceFrames();dom.document.body.querySelector('.game-feedback').querySelector('button').click();assert.match(dom.document.body.textContent,/Попробуем ещё раз/);assert.match(dom.document.body.textContent,/♥ 0/);dom.app.destroy()});
  test('Double submit is blocked',()=>{const p=B.defaults();p.titleScreen.enabled=false;p.audio.effects=false;p.questions=[p.questions[0]];const dom=mount(p);const input=dom.document.body.querySelectorAll('input').find(i=>i.value===p.questions[0].options[0].id);input.checked=true;input.onchange();const form=dom.document.body.querySelector('.answer-form');form.querySelectorAll('button').at(-1).click();form.querySelectorAll('button').at(-1).click();assert.match(dom.document.body.querySelector('.game-hud').textContent,/★ 10/);dom.app.destroy()});
  test('Timer ticks without extension control, pause or player label',()=>{const p=B.defaults();p.titleScreen.enabled=false;p.audio.effects=false;p.scoring.timer=true;p.scoring.seconds=30;p.player.name='Игрок';const dom=mount(p);const interval=[...dom.timers.values()][0];assert.equal(dom.document.body.querySelector('.game-controls'),null);interval();assert.match(dom.document.body.querySelector('.game-hud').textContent,/0:29/);assert(!dom.document.body.textContent.includes('Пауза'));assert(!dom.document.body.querySelector('.game-hud').textContent.includes('Игрок'));dom.app.destroy();assert.equal(dom.timers.size,0)});
  test('All remaining question types execute in the game',()=>{for(const type of ['multiple','text','oral','order']){const p=B.defaults(),q=B.question(type);p.titleScreen.enabled=false;p.audio.effects=false;p.questions=[q];const dom=mount(p),body=dom.document.body;const form=body.querySelector('.answer-form');if(type==='multiple'){const input=body.querySelectorAll('input').find(x=>x.value===q.options[0].id);input.checked=true;input.checked=true;input.onchange();form.querySelectorAll('button').at(-1).click()}if(type==='text'){body.querySelector('input').value='Ответ';form.querySelectorAll('button').at(-1).click()}if(type==='oral'){form.querySelector('button').click()}if(type==='order'){for(let i=0;i<q.options.length;i++){for(let j=0;j<q.options.length;j++){const list=body.querySelector('.order-list');const rows=list.children;const current=rows.findIndex(row=>row.textContent.includes(q.options[i].text));if(current<=i)break;rows[current].querySelectorAll('button')[0].click()}}form.querySelectorAll('button').at(-1).click()}dom.advanceFrames();assert.match(body.querySelector('.game-feedback').textContent,/Верно/);dom.app.destroy()}});
  test('Total timer resets after life timeout',()=>{const p=B.defaults();p.titleScreen.enabled=false;p.audio.effects=false;p.scoring.timer=true;p.scoring.timerMode='total';p.scoring.seconds=30;const dom=mount(p),interval=[...dom.timers.values()][0];for(let i=0;i<30;i++)interval();dom.advanceFrames();dom.document.body.querySelector('.timeout-cover').querySelector('button').click();assert.match(dom.document.body.querySelector('.game-hud').textContent,/0:30/);assert.match(dom.document.body.querySelector('.game-hud').textContent,/♥ 2/);dom.app.destroy()});
  test('Short configured timer shows one timeout and waits for continuation',()=>{for(const mode of ['life','end','extend']){const p=B.defaults();p.titleScreen.enabled=false;p.audio.effects=false;p.scoring.timer=true;p.scoring.seconds=3;p.scoring.timeout=mode;const dom=mount(p),interval=[...dom.timers.values()][0];assert.match(dom.document.body.querySelector('.hud-timer').textContent,/0:03/);for(let i=0;i<6;i++)interval();assert.equal(dom.document.body.querySelectorAll('.timeout-cover').length,1);assert.match(dom.document.body.querySelector('.timeout-cover').textContent,/Время закончилось/);dom.document.body.querySelector('.timeout-cover').querySelector('button').click();assert.equal(dom.document.body.querySelector('.timeout-cover'),null);if(mode==='end'){assert.match(dom.document.body.querySelector('.game-cover').textContent,/Попробуем ещё раз/);assert.match(dom.document.body.querySelector('.cover-rules').textContent,/♥ 0\/3/)}else assert.match(dom.document.body.querySelector('.hud-timer').textContent,mode==='extend'?/0:30/:/0:03/);dom.app.destroy()}});
  test('Result appears once after throw and takes configured styling',()=>{const p=B.defaults();p.titleScreen.enabled=false;p.audio.effects=false;p.resultScreen.background='#ff0011';p.resultScreen.width=640;p.resultScreen.button='Далее';p.resultScreen.buttonStyle.color='#0011ff';const dom=mount(p);const input=dom.document.body.querySelectorAll('input').find(i=>i.value===p.questions[0].options[0].id);input.checked=true;dom.document.body.querySelector('.answer-form').querySelector('button').click();assert(dom.document.body.querySelector('.game-feedback').hidden);dom.advanceFrames();const result=dom.document.body.querySelector('.game-feedback');assert.equal(result.hidden,false);assert.equal(result.style.background,'#ff0011');assert.equal(result.style.width,'640px');assert.equal(result.querySelectorAll('button').length,1);assert.equal(result.querySelector('button').textContent,'Далее');assert.equal(result.querySelector('button').style.background,'#0011ff');dom.app.destroy()});
  test('Timer stays in slide center and HUD styles are independent',()=>{const p=B.defaults();p.titleScreen.enabled=false;p.scoring.timer=true;p.scene.objects.find(o=>o.id==='hud').x=80;p.hudStyle.timer.color='#ee1234';p.hudStyle.score.fontSize=35;const dom=mount(p);assert.equal(dom.document.body.querySelector('.hud-timer').style.left,'520px');assert.equal(dom.document.body.querySelector('.hud-timer').style.color,'#ee1234');assert.equal(dom.document.body.querySelector('.hud-score').style.fontSize,'35px');dom.app.destroy()});
  test('Old projects gain new controls and retain short duration',()=>{const p=B.defaults();delete p.resultScreen;delete p.hudStyle;delete p.timeoutScreen;delete p.titleScreen.backgroundOpacity;p.scoring.seconds=4;const loaded=B.load(p);assert(loaded.resultScreen.buttonStyle);assert(loaded.hudStyle.timer);assert(loaded.timeoutScreen);assert.equal(loaded.titleScreen.backgroundOpacity,1);assert.equal(loaded.scoring.seconds,4)});
  test('Title background transparency leaves text opaque',()=>{const p=B.defaults();p.titleScreen.backgroundOpacity=.25;const dom=mount(p);assert.equal(dom.document.body.querySelector('.screen-background').style.opacity,.25);assert.equal(dom.document.body.querySelector('.game-cover').style.opacity,undefined);dom.app.destroy()});
  test('Full-slide finals ignore previous card dimensions',()=>{const p=B.defaults();p.winScreen.width=500;p.winScreen.height=300;p.winScreen.radius=45;const dom=environment(),c=vm.createContext(dom.env);vm.runInContext(source+'\n'+game+';this.app=mountBasketball(document.body,'+JSON.stringify(p)+',Basketball,{screen:"win",editor:true})',c);const cover=dom.document.body.querySelector('.game-cover');assert.equal(cover.style.width,'1200px');assert.equal(cover.style.height,'675px');assert.equal(cover.style.borderRadius,'0px');c.app.destroy()});
  test('Victory with one life, custom points and bonus reports real statistics',()=>{const p=B.defaults();p.titleScreen.enabled=false;p.audio.effects=false;p.scoring.lives=2;p.scoring.bonusEvery=2;p.scoring.bonusPoints=7;p.questions.forEach((q,i)=>{q.type='oral';q.oralMode='self';q.points=[12,18,25][i]});const dom=mount(p);for(const good of [false,true,true]){dom.document.body.querySelector('.answer-form').querySelectorAll('button')[good?0:1].click();dom.advanceFrames();dom.document.body.querySelector('.game-feedback').querySelector('button').click()}assert.match(dom.document.body.textContent,/Отличная игра/);const stats=dom.document.body.querySelector('.cover-rules').textContent;assert.match(stats,/Очки: 50/);assert.match(stats,/3\/3 · ✓ 2 · ✕ 1 · ♥ 1\/2/);dom.app.destroy()});
  test('Reduced motion completes result',()=>{const p=B.defaults();p.titleScreen.enabled=false;p.audio.effects=false;p.accessibility.reducedMotion=true;const dom=mount(p);const answer=dom.document.body.querySelectorAll('input').find(i=>i.value===p.questions[0].options[0].id);answer.checked=true;answer.onchange();dom.document.body.querySelector('.answer-form').querySelectorAll('button').at(-1).click();dom.advanceFrames();assert(dom.document.body.querySelector('.game-feedback').querySelector('button'));dom.app.destroy()});
  test('LaTeX templates from all four PDF pages render',()=>{const templates=[['a^2+b^2=c^2','msup'],['\\frac{x+1}{y-2}','mfrac'],['a_{n+1}','msub'],['\\sqrt{a+b}','msqrt'],['\\sqrt[n]{a}','mroot'],['\\left(\\frac{a}{b}\\right)','mfrac'],['\\sum_{i=1}^{n} i','munderover'],['\\lim_{x \\to 0} f(x)','munder'],['25\\%','%'],['\\angle ABC','∠'],['90^\\circ','°'],['\\triangle ABC','△'],['a \\parallel b','∥'],['a \\perp b','⊥'],['\\overline{AB}','mover'],['S=24\\text{ см}^2','mtext'],['\\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}','mfrac'],['\\begin{cases} x+y=5 \\\\ x-y=1 \\end{cases}','mtable']];for(const [source,tag] of templates){const result=M.latex(source);assert(result.includes(tag),source);assert(!result.includes('math-error'))}assert(M.rich('Текст $a^2$ и $$\\frac{1}{2}$$').includes('display="block"'))});
  test('Mathematical answer equivalence',()=>{const q=B.question('text');for(const [a,b] of [['3/4','0,75'],['75%','0.75'],['\\frac{1}{2}','0.5'],['\\sqrt{9}','3'],['2^3','8'],['2(3+4)','14'],['-2^2','-4'],['\\sqrt[3]{8}','2']]){q.answers=[a];assert(B.check(q,b),a+' = '+b)}q.mathAnswers=false;q.answers=['3/4'];assert(!B.check(q,'0.75'))});
  test('Math parser rejects scripts, unsupported commands and invalid arithmetic',()=>{for(const input of ['alert(1)','window.location','1/0','sqrt(-1)','2**3','constructor','fetch(1)','2+',''])assert.equal(M.numeric(input),null,input);assert(!M.rich('$\\href{javascript:alert(1)}{click}$').includes('<a'));assert(!M.rich('<img onerror="x"> $x^2$').includes('<img'));assert(M.rich('$\\frac{1}$').includes('math-error'))});
  test('Checking requires no form or change event',()=>{const p=B.defaults();p.titleScreen.enabled=false;p.audio.effects=false;const dom=mount(p);assert.equal(dom.document.body.querySelector('form'),null);const correct=dom.document.body.querySelectorAll('input').find(i=>i.value===p.questions[0].options[0].id);correct.checked=true;dom.document.body.querySelector('.answer-form').querySelector('button').click();assert.match(dom.document.body.querySelector('.game-hud').textContent,/★ 10/);dom.app.destroy()});
  test('Text answer checks on Enter',()=>{const p=B.defaults(),q=B.question('text');q.answers=['3/4'];p.questions=[q];p.titleScreen.enabled=false;p.audio.effects=false;const dom=mount(p),input=dom.document.body.querySelector('input');input.value='0,75';dom.document.body.querySelector('.answer-form').dispatch('keydown',{key:'Enter',target:input,preventDefault(){}});assert.match(dom.document.body.querySelector('.game-hud').textContent,/★ 10/);dom.app.destroy()});
  test('Distinct built-in audio effects unlock on click',()=>{const p=B.defaults();p.questions=[p.questions[0]];p.scoring.lives=1;const calls=[],dom=environment();let resumes=0;const param=()=>({set value(v){calls.push(v)},get value(){return 0},setValueAtTime(v){calls.push(v)},exponentialRampToValueAtTime(){}});class AudioContext{constructor(){this.currentTime=0;this.sampleRate=22050;this.destination={}}resume(){resumes++;return Promise.resolve()}close(){return Promise.resolve()}createGain(){return {gain:param(),connect(){}}}createOscillator(){return {frequency:param(),connect(){},start(){},stop(){}}}createBuffer(_,size){return {getChannelData:()=>new Float32Array(size)}}createBufferSource(){return {connect(){},start(){calls.push('noise')},stop(){}}}createBiquadFilter(){return {frequency:param(),connect(){}}}}dom.env.AudioContext=AudioContext;const c=vm.createContext(dom.env);vm.runInContext(source+'\n'+game+';this.app=mountBasketball(document.body,'+JSON.stringify(p)+')',c);dom.document.body.querySelector('.game-cover').querySelector('button').click();assert(resumes>0);let input=dom.document.body.querySelectorAll('input').find(i=>i.value===p.questions[0].options[0].id);input.checked=true;dom.document.body.querySelector('.answer-form').querySelector('button').click();dom.advanceFrames();assert(calls.includes(523)&&calls.includes(659)&&calls.includes(784));assert(calls.includes(5200)&&calls.includes('noise'));dom.document.body.querySelector('.game-feedback').querySelector('button').click();dom.document.body.querySelector('.game-cover').querySelector('button').click();input=dom.document.body.querySelectorAll('input').find(i=>i.value!==p.questions[0].options[0].id);input.checked=true;dom.document.body.querySelector('.answer-form').querySelector('button').click();dom.advanceFrames();assert(calls.includes(220)&&calls.includes(164));assert(calls.includes(150)&&calls.includes(650));c.app.destroy()});
  function checkFreshQuestion(game,root=game.document.body){
    game.advanceFrames();
    const heading=root.querySelector('.question-title');
    assert(heading);
    assert(game.document.activeElement===heading,'Opening a question must not focus the first answer');
    assert.equal(heading.tabIndex,-1);
    assert.equal(root.querySelector('.answer-form').querySelector('input:checked'),null);
  }
  test('First and subsequent questions start without a highlighted answer',()=>{
    const p=B.defaults();
    p.audio.effects=false;
    p.questions=['single','multiple','oral','order'].map(type=>B.question(type));
    const game=mount(p),body=game.document.body;
    body.querySelector('.game-button').click();
    for(const q of p.questions){
      checkFreshQuestion(game);
      const form=body.querySelector('.answer-form');
      if(q.type==='single'||q.type==='multiple'){
        const answer=form.querySelectorAll('input').find(input=>input.value===q.options[0].id);
        answer.focus();
        game.advanceFrames();
        assert(game.document.activeElement===answer);
        answer.checked=true;
      }
      form.querySelectorAll('button').at(-1).click();
      game.advanceFrames();
      body.querySelector('.game-feedback').querySelector('button').click();
    }
    game.app.destroy();
  });
  test('Free text still accepts typing immediately',()=>{
    const p=B.defaults();p.titleScreen.enabled=false;p.questions=[B.question('text')];
    const game=mount(p);game.advanceFrames();
    assert(game.document.activeElement===game.document.body.querySelector('.text-answer'));
    game.app.destroy();
  });
  const html=await readFile(new URL('index.html',root),'utf8');
  function editor(dom=environment()){
    dom.parseHTML(dom.document.body,html.match(/<body>([\s\S]*?)<script>/)[1]);
    const context=vm.createContext(dom.env);
    for(const match of html.matchAll(/<script>([\s\S]*?)<\/script>/g))vm.runInContext(match[1],context);
    return dom;
  }
  const dom=editor();
  function noBall(root){
    assert(root.querySelector('.game-cover'));
    assert.equal(root.querySelector('.object-ball'),null);
    assert.equal(root.querySelector('.cover-ball'),null);
    assert(!root.textContent.includes('🏀'));
  }
  test('Timeout removes the court and preserves the answer on extension',()=>{
    const p=B.defaults();
    p.titleScreen.enabled=false;p.audio.effects=false;p.scoring.timer=true;
    p.scoring.seconds=1;p.scoring.timeout='extend';p.timeoutScreen.backgroundOpacity=0;
    p.questions=[B.question('text')];
    const game=mount(p),body=game.document.body;
    body.querySelector('.text-answer').value='Ответ';
    const tick=[...game.timers.values()][0];
    tick();noBall(body);
    assert.equal(body.querySelector('.screen-background').style.opacity,0);
    body.querySelector('.timeout-cover').querySelector('button').click();
    assert(body.querySelector('.object-ball'));
    assert.equal(body.querySelector('.text-answer').value,'Ответ');
    body.querySelector('.answer-form').querySelector('button').click();
    game.advanceFrames();
    assert.match(body.querySelector('.game-feedback').textContent,/Верно/);
    game.app.destroy();
  });
  const controls=editor(),byId=id=>controls.document.getElementById(id);
  const tab=name=>byId('tabs').onclick({target:{dataset:{tab:name}}});
  const preview=byId('preview-root'),settings=byId('settings');
  const change=(path,n)=>{
    const field=settings.querySelector('[data-path="'+path+'"]');
    field.focus();field.dispatch('focus');field.value=String(n);field.dispatch('input');field.dispatch('change');
    assert.equal(controls.document.activeElement,field,path);
  };
  async function save(){
    byId('save-project').click();
    return JSON.parse(await controls.downloads.filter(d=>d.blob).at(-1).blob.text());
  }
  async function load(project){
    byId('project-file').files=[new Blob([JSON.stringify(project)])];
    await byId('project-file').onchange();
    assert.equal(byId('toast').textContent,'Проект восстановлен');
  }
  await load(B.defaults());
  function dragQuestion(dx,dy,{scale=1,height=260,selector='.question-number',cancel=false}={}){
    const panel=preview.querySelector('.question-panel');
    preview.querySelector('.game-viewport').clientWidth=1200*scale;
    panel.offsetHeight=height;
    const pointer={button:0,pointerId:7,clientX:50,clientY:75,preventDefault(){}};
    panel.querySelector(selector).dispatch('pointerdown',pointer);
    panel.dispatch('pointermove',{...pointer,clientX:50+dx/2,clientY:75+dy/2});
    panel.dispatch('pointermove',{...pointer,clientX:50+dx,clientY:75+dy});
    panel.dispatch(cancel?'pointercancel':'pointerup',pointer);
  }
  function checkPosition(x,y,root=preview){
    const panel=root.querySelector('.question-panel');
    assert.equal(panel.style.left,x+'px');
    assert.equal(panel.style.top,y+'px');
    if(root===preview)for(const [axis,value] of [['x',x],['y',y]]){
      const field=settings.querySelector('[data-path="questionStyle.'+axis+'"]');
      if(field)assert.equal(Number(field.value),value);
    }
  }
  test('Question drag uses slide scale, keeps answers and commits once',()=>{
    tab('style');
    const answer=preview.querySelector('.answer-form').querySelector('input');
    answer.checked=true;
    dragQuestion(48,-60,{scale:.5});
    checkPosition(446,40);
    assert.equal(preview.querySelector('.answer-form').querySelector('input'),answer);
    assert(answer.checked);
    byId('undo').click();checkPosition(350,160);
    byId('redo').click();checkPosition(446,40);
    dragQuestion(22,20,{cancel:true});checkPosition(446,40);
  });
  test('Question stays inside all four edges and responds to keyboard movement',()=>{
    dragQuestion(2000,2000,{height:240,selector:'.question-title'});
    checkPosition(680,435);
    dragQuestion(-2000,-2000);
    checkPosition(0,0);
    const handle=preview.querySelector('.question-number');
    for(const key of ['ArrowRight','ArrowDown'])handle.dispatch('keydown',{key,shiftKey:key==='ArrowRight',preventDefault(){},stopPropagation(){}});
    checkPosition(10,1);
    tab('questions');dragQuestion(90,20);checkPosition(100,21);
    settings.querySelectorAll('[data-question]')[1].click();checkPosition(100,21);
  });
  const movedProject=await save();
  await load(B.defaults());await load(movedProject);
  function checkFeedbackPosition(root,x,y){
    const result=root.querySelector('.game-feedback');
    assert.equal(result.hidden,false);
    assert.equal(result.style.left,x+'px');
    assert.equal(result.style.top,y+'px');
    assert.equal(result.style.transform,'none');
  }
  test('Both result previews stay centered after dragging, reloading and resizing',()=>{
    tab('result');
    // The test panel is 520 × 320 at (100, 21), so its center is (360, 181).
    for(const screen of ['correct','incorrect']){
      settings.querySelector('[data-screen="'+screen+'"]').click();
      checkFeedbackPosition(preview,80,61);
    }
    change('resultScreen.width',1160);checkFeedbackPosition(preview,0,61);
    change('resultScreen.width',560);checkFeedbackPosition(preview,80,61);
    change('resultScreen.height',400);checkFeedbackPosition(preview,80,0);
    change('resultScreen.height',240);checkFeedbackPosition(preview,80,61);
  });
  test('A smaller result is centered on the moved question after the throw',()=>{
    const p=B.defaults();
    p.titleScreen.enabled=false;p.audio.effects=false;
    p.questions=[B.question('oral')];
    p.questionStyle.width=555;
    Object.assign(p.resultScreen,{width:544,height:214});
    const game=mount(p),body=game.document.body;
    const panel=body.querySelector('.question-panel');
    panel.offsetHeight=369;
    game.app.positionQuestion(579,137);
    panel.querySelector('button').click();
    assert.equal(panel.offsetHeight,0);
    game.advanceFrames();
    checkFeedbackPosition(body,584.5,214.5);
    game.app.destroy();
  });
  test('Results follow the visible question and only move enough to fit the slide',()=>{
    const p=B.defaults();
    p.titleScreen.enabled=false;p.audio.effects=false;
    p.questions=[B.question('oral'),B.question('oral')];
    Object.assign(p.questionStyle,{x:680,y:450});
    Object.assign(p.resultScreen,{width:560,height:260});
    const game=mount(p),body=game.document.body;
    for(const [choice,height,y] of [[0,400,345],[1,200,415]]){
      body.querySelector('.question-panel').offsetHeight=height;
      game.app.positionQuestion();
      body.querySelector('.answer-form').querySelectorAll('button')[choice].click();
      game.advanceFrames();
      checkFeedbackPosition(body,640,y);
      body.querySelector('.game-feedback').querySelector('button').click();
    }
    game.app.destroy();
  });
  byId('export-html').click();
  const movedHtml=await controls.downloads.filter(d=>d.blob).at(-1).blob.text();
  test('Dragged position survives reload, testing and standalone export without drag controls',()=>{
    tab('style');checkPosition(100,21);
    byId('test').click();preview.querySelector('.game-button').click();
    checkFreshQuestion(controls,preview);
    checkPosition(100,21);
    assert.equal(preview.querySelector('.movable-question'),null);
    byId('preview').click();
    const exportedGame=environment(),body=exportedGame.document.body;
    exportedGame.parseHTML(body,'<main id="game"></main>');
    vm.runInContext(movedHtml.match(/<script>([\s\S]*?)<\/script>/)[1],vm.createContext(exportedGame.env));
    body.querySelector('.game-button').click();
    checkFreshQuestion(exportedGame);
    checkPosition(100,21,body);
    assert.equal(body.querySelector('.question-number').onpointerdown,undefined);
    body.querySelector('input').checked=true;
    body.querySelector('.answer-form').querySelector('button').click();
    exportedGame.advanceFrames();
    checkFeedbackPosition(body,80,61);
  });
  await load(B.defaults());
  const withExplanation=B.defaults();
  withExplanation.questions[1].explanation='Несёт, несут. Ударные окончания указывают на I спряжение.';
  withExplanation.resultScreen.buttonStyle.fontSize=19;
  await load(withExplanation);
  const resultSlider=key=>settings.querySelector('[data-path="resultScreen.'+key+'"]');
  const resultNumber=key=>settings.querySelector('[data-precise="resultScreen.'+key+'"]');
  function checkResult(root){
    const result=root.querySelector('.game-feedback');
    assert.match(result.textContent,/Несёт, несут/);
    assert.equal(result.style.width,'792px');
    assert.equal(result.style.height,'355px');
    assert.equal(result.style.fontSize,'34px');
    assert.equal(result.querySelector('button').style.fontSize,'19px');
  }
  test('Explanation sliders preview the selected question and undo a drag in one step',()=>{
    tab('questions');settings.querySelectorAll('[data-question]')[1].click();tab('result');
    const slider=resultSlider('width');
    for(const key of ['width','height','fontSize'])assert.equal(resultSlider(key).type,'range');
    for(const value of [600,680,792]){slider.value=String(value);slider.dispatch('input')}
    slider.dispatch('change');
    assert.equal(Number(resultNumber('width').value),792);
    byId('undo').click();assert.equal(Number(resultSlider('width').value),560);
    byId('redo').click();assert.equal(Number(resultSlider('width').value),792);
    change('resultScreen.height',355);change('resultScreen.fontSize',34);
    for(const screen of ['correct','incorrect']){
      settings.querySelector('[data-screen="'+screen+'"]').click();
      checkResult(preview);
    }
  });
  let preciseCount=0;
  test('Typing precise sizes updates the matching slider only',()=>{
    for(const [key,value] of [['width',792],['height',355],['fontSize',34]]){
      const input=resultNumber(key);
      assert.equal(Number(input.value),value);
      for(const size of [value+1,value]){
        input.value=String(size);input.dispatch('input');input.dispatch('change');
        assert.equal(Number(resultSlider(key).value),size);
      }
      checkResult(preview);preciseCount++;
    }
  });
  const resultProject=await save();
  await load(B.defaults());await load(resultProject);
  tab('questions');settings.querySelectorAll('[data-question]')[1].click();tab('result');
  test('Custom result dimensions and font survive JSON reload',()=>checkResult(preview));
  resultProject.questions=[resultProject.questions[1]];
  resultProject.titleScreen.enabled=false;
  await load(resultProject);
  byId('export-html').click();
  const resultHtml=await controls.downloads.filter(d=>d.blob).at(-1).blob.text();
  test('Standalone game shows the same explanation text, window and button sizes',()=>{
    const exportedGame=environment(),body=exportedGame.document.body;
    exportedGame.parseHTML(body,'<main id="game"></main>');
    vm.runInContext(resultHtml.match(/<script>([\s\S]*?)<\/script>/)[1],vm.createContext(exportedGame.env));
    body.querySelector('input').checked=true;
    body.querySelector('.answer-form').querySelector('button').click();
    exportedGame.advanceFrames();
    checkResult(body);
  });
  await load(B.defaults());
  test('Answer preview never replaces the selected final screen',()=>{
    tab('final');settings.querySelector('[data-screen="win"]').click();
    tab('result');settings.querySelector('[data-screen="incorrect"]').click();
    change('resultScreen.glowSize',41);
    assert(preview.querySelector('.incorrect'));
    tab('final');noBall(preview);
    assert.match(preview.textContent,/Отличная игра/);
  });
  const covers=['title','win','lose','timeout'];
  const show=name=>{
    tab(name==='title'?'title':'final');
    if(name!=='title')settings.querySelector('[data-screen="'+name+'"]').click();
  };
  const legacy=B.defaults();
  delete legacy.sharedFinalStyle;
  for(const screen of [legacy.winScreen,legacy.loseScreen,legacy.timeoutScreen]){
    delete screen.image;
    delete screen.imageHeight;
  }
  legacy.titleScreen.enabled=false;
  legacy.questions=[B.question('oral')];
  await load(legacy);
  test('Victory has no built-in trophy or placeholder in older projects',()=>{
    show('win');
    assert(!preview.textContent.includes('🏆'));
    assert.equal(preview.querySelector('.game-cover').firstChild.tagName,'H1');
  });
  const gif='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
  controls.env.FileReader=class{readAsDataURL(file){this.result=file.data;this.onload()}};
  async function uploadFinal(name,data){
    const upload=settings.querySelector('[data-media="'+name+'Screen.image"]');
    upload.files=[{name:name+'.gif',type:'image/gif',size:34,data}];
    upload.onchange();
    await new Promise(resolve=>setImmediate(resolve));
  }
  await uploadFinal('win',gif);
  const prizeProject=await save();
  await load(prizeProject);
  test('Uploaded image appears only above the victory title after JSON reload',()=>{
    for(const name of covers){
      show(name);
      const cover=preview.querySelector('.game-cover');
      if(name==='win'){
        assert.equal(cover.firstChild.src,gif);
        assert.equal(cover.children[1].tagName,'H1');
      }else assert.equal(cover.querySelector('.final-image'),null);
    }
  });
  byId('export-html').click();
  const prizeHtml=await controls.downloads.filter(d=>d.blob).at(-1).blob.text();
  test('Custom victory image survives export and can be removed in the editor',()=>{
    const game=environment(),body=game.document.body;
    game.parseHTML(body,'<main id="game"></main>');
    vm.runInContext(prizeHtml.match(/<script>([\s\S]*?)<\/script>/)[1],vm.createContext(game.env));
    body.querySelector('.answer-form').querySelector('button').click();
    game.advanceFrames();
    body.querySelector('.game-feedback').querySelector('button').click();
    assert.equal(body.querySelector('.final-image').src,gif);
    show('win');
    settings.querySelector('[data-clear-media="winScreen.image"]').click();
    assert.equal(preview.querySelector('.game-cover').firstChild.tagName,'H1');
  });
  const control=path=>settings.querySelector('[data-path="'+path+'"]');
  function toggle(path,checked){
    const box=control(path);
    box.checked=checked;
    box.dispatch('change');
  }
  const loseGif=gif.replace('AIAAAAAA','AIAAAP8A'),timeoutGif=gif.replace('AAP///','A/////');
  prizeProject.scoring.seconds=1;
  prizeProject.scoring.timeout='end';
  await load(prizeProject);
  await uploadFinal('lose',loseGif);
  await uploadFinal('timeout',timeoutGif);
  test('Linking takes the selected style, skips the disabled timer and undoes in one step',()=>{
    assert.equal(control('sharedFinalStyle').checked,false);
    change('loseScreen.titleSize',67);
    change('loseScreen.buttonStyle.width',325);
    toggle('sharedFinalStyle',true);
    assert.equal(Number(control('winScreen.titleSize').value),67);
    assert.equal(Number(control('winScreen.buttonStyle.width').value),325);
    assert.equal(Number(control('timeoutScreen.titleSize').value),54);
    byId('undo').click();
    assert.equal(control('sharedFinalStyle').checked,false);
    assert.equal(Number(control('winScreen.titleSize').value),54);
    byId('redo').click();
    change('timeoutScreen.titleSize',48);
    assert.equal(Number(control('loseScreen.titleSize').value),67);
  });
  test('Enabling the timer joins the current style and edits propagate from all three screens',()=>{
    tab('scoring');toggle('scoring.timer',true);
    show('timeout');
    assert.equal(preview.querySelector('h1').style.fontSize,'67px');
    change('timeoutScreen.imageHeight',116);
    change('winScreen.buttonStyle.color','#773300');
    change('loseScreen.textColor','#fffabc');
    change('loseScreen.glowSize',43);
    change('timeoutScreen.button','Завершить');
    for(const name of ['win','lose','timeout']){
      assert.equal(Number(control(name+'Screen.imageHeight').value),116);
      assert.equal(control(name+'Screen.buttonStyle.color').value,'#773300');
      assert.equal(control(name+'Screen.textColor').value,'#fffabc');
      assert.equal(Number(control(name+'Screen.glowSize').value),43);
    }
  });
  const linked=await save();
  await load(linked);
  test('Shared appearance preserves each image and caption across save and reload',()=>{
    assert.equal(control('sharedFinalStyle').checked,true);
    for(const [name,data] of Object.entries({win:gif,lose:loseGif,timeout:timeoutGif})){
      show(name);
      const image=preview.querySelector('.final-image');
      assert.equal(image.src,data);
      assert.equal(image.style.height,'116px');
      assert.equal(preview.querySelector('.game-button').textContent,
        name==='timeout'?'Завершить':prizeProject[name+'Screen'].button);
    }
  });
  byId('export-html').click();
  const linkedHtml=await controls.downloads.filter(d=>d.blob).at(-1).blob.text();
  test('Export uses the custom time and loss images with the shared button styling',()=>{
    const game=environment(),body=game.document.body;
    game.parseHTML(body,'<main id="game"></main>');
    vm.runInContext(linkedHtml.match(/<script>([\s\S]*?)<\/script>/)[1],vm.createContext(game.env));
    [...game.timers.values()][0]();
    assert.equal(body.querySelector('.final-image').src,timeoutGif);
    body.querySelector('.game-button').click();
    assert.equal(body.querySelector('.final-image').src,loseGif);
    assert.equal(body.querySelector('.game-button').style.background,'#773300');
  });
  test('Disabling the timer or unlinking makes subsequent edits independent',()=>{
    tab('scoring');toggle('scoring.timer',false);show('win');
    change('winScreen.titleSize',49);
    assert.equal(Number(control('timeoutScreen.titleSize').value),67);
    assert.equal(Number(control('loseScreen.titleSize').value),49);
    toggle('sharedFinalStyle',false);
    change('loseScreen.buttonStyle.width',210);
    assert.equal(Number(control('winScreen.buttonStyle.width').value),325);
  });
  await load(B.defaults());
  function checkCover(root,heading,subtitle,button){
    noBall(root);
    assert.equal(root.querySelector('h1').style.fontSize,heading+'px');
    assert.equal(root.querySelector('.cover-subtitle').style.fontSize,subtitle+'px');
    assert.equal(root.querySelector('.game-button').style.fontSize,button+'px');
  }
  test('Title, subtitle and button sizes change independently on each screen',()=>{
    for(const [i,name] of covers.entries()){
      show(name);
      const path=name+'Screen.';
      change(path+'titleSize',60+i);
      change(path+'buttonStyle.fontSize',18+i);
      checkCover(preview,60+i,27,18+i);
      change(path+'subtitleSize',38-i);
      checkCover(preview,60+i,38-i,18+i);
      change(path+'buttonStyle.fontSize',22+i);
      checkCover(preview,60+i,38-i,22+i);
      change(path+'backgroundOpacity',0);
      checkCover(preview,60+i,38-i,22+i);
    }
  });
  const saved=await save();
  await load(B.defaults());await load(saved);
  test('JSON reload keeps independent fonts and transparent screens without a ball',()=>{
    for(const [i,name] of covers.entries()){
      show(name);checkCover(preview,60+i,38-i,22+i);
      assert.equal(preview.querySelector('.screen-background').style.opacity,0);
    }
    tab('scene');assert(preview.querySelector('.object-ball'));
  });
  const restored=environment();
  function request(result){
    const req={result};
    queueMicrotask(()=>req.onsuccess());
    return req;
  }
  restored.env.indexedDB.open=()=>request({transaction:()=>({objectStore:()=>({get:()=>request(saved)})})});
  editor(restored);
  await new Promise(resolve=>setImmediate(resolve));
  test('Restoring autosave keeps cover settings and the court separate',()=>{
    const id=name=>restored.document.getElementById(name);
    id('modal-actions').querySelector('button').click();
    assert.equal(id('toast').textContent,'Автосохранение восстановлено');
    for(const [i,name] of covers.entries()){
      id('tabs').onclick({target:{dataset:{tab:name==='title'?'title':'final'}}});
      if(name!=='title')id('settings').querySelector('[data-screen="'+name+'"]').click();
      checkCover(id('preview-root'),60+i,38-i,22+i);
    }
  });
  test('Project volume shortcut opens the single master volume control',()=>{
    tab('project');settings.querySelector('[data-action="audio"]').click();
    assert(settings.querySelector('[data-path="audio.volume"]'));
  });
  const expected=await save(),paths=new Set();
  let ranges=0,numbers=preciseCount;
  for(const entry of byId('tabs').querySelectorAll('[data-tab]')){
    tab(entry.dataset.tab);
    for(const field of settings.querySelectorAll('[data-path]')){
      if(!['number','range'].includes(field.type))continue;
      const path=field.dataset.path;
      assert(!paths.has(path),'Duplicate setting '+path);paths.add(path);
      if(field.type==='range')ranges++;else numbers++;
      const keys=path.split('.'),key=keys.pop(),target=keys.reduce((obj,k)=>obj[k],expected);
      assert.equal(Number(field.value),target[key],path);
      const value=Number(field.value)===Number(field.min)?Number(field.max):Number(field.min);
      change(path,value);
      target[key]=value;
      assert.deepEqual(await save(),expected,'Only '+path+' should change');
      if(path.endsWith('.backgroundOpacity')){
        noBall(preview);
        assert.equal(preview.querySelector('.screen-background').style.opacity,value);
      }
      if(['glowStrength','glowSize','radius'].includes(key)){
        const element=path.includes('.buttonStyle.')?'.game-button':
          path.startsWith('hudStyle.')?'.hud-'+keys[1]:
          path.startsWith('questionStyle.')?'.question-panel':
          path.startsWith('resultScreen.')?'.game-feedback':'.game-cover';
        const style=preview.querySelector(element).style;
        if(path==='questionStyle.radius')assert.equal(preview.querySelector('.game-scene').style['--q-radius'],value+'px');
        else if(key==='radius')assert.equal(style.borderRadius,value+'px',path);
        else assert(style.boxShadow.includes('0 0 '+target.glowSize+'px rgba(')&&
          style.boxShadow.includes(','+target.glowStrength+')'),path);
      }
    }
  }
  test('Every range and number control writes only its own project field',()=>{
    assert.equal(ranges,52);assert.equal(numbers,53);
  });
  tab('scene');
  for(const field of byId('inspector').querySelectorAll('[data-path]')){
    const path=field.dataset.path,[,,index,key]=path.split('.');
    const value=Number(field.value)===Number(field.min)?Number(field.max):Number(field.min);
    const current=byId('inspector').querySelector('[data-path="'+path+'"]');
    current.value=String(value);current.dispatch('change');
    expected.scene.objects[index][key]=value;
    assert.deepEqual(await save(),expected,'Only '+path+' should change');
    numbers++;
  }
  tab('questions');
  settings.querySelectorAll('[data-question]')[2].click();
  change('questions.2.tolerance',0.01);
  expected.questions[2].tolerance=0.01;
  const withTolerance=await save();
  test('Object inspector values and fractional answer tolerance remain independent',()=>{
    assert.deepEqual(withTolerance,expected);
  });
  numbers++;
  test('Editor initialization and all panels',()=>{assert(dom.document.getElementById('settings').textContent.includes('Язык игры'));const tabs=dom.document.getElementById('tabs');for(const name of ['title','scene','player','equipment','questions','style','scoring','audio','final','accessibility','export','project']){tabs.onclick({target:{dataset:{tab:name}}});assert(dom.document.getElementById('settings').textContent.length>20)}});
  test('Question creation, undo and redo',()=>{const tabs=dom.document.getElementById('tabs');tabs.onclick({target:{dataset:{tab:'questions'}}});const before=dom.document.getElementById('settings').querySelectorAll('[data-question]').length;dom.document.getElementById('settings').querySelector('[data-action="add-question"]').click();assert.equal(dom.document.getElementById('settings').querySelectorAll('[data-question]').length,before+1);dom.document.getElementById('undo').click();assert.equal(dom.document.getElementById('settings').querySelectorAll('[data-question]').length,before);dom.document.getElementById('redo').click();assert.equal(dom.document.getElementById('settings').querySelectorAll('[data-question]').length,before+1);dom.document.getElementById('undo').click()});
  test('Object drag, resize and undo',()=>{dom.document.getElementById('tabs').onclick({target:{dataset:{tab:'player'}}});let hero=dom.document.body.querySelector('.object-player');hero.onpointerdown({button:0,clientX:0,clientY:0,pointerId:1,target:hero,preventDefault(){}});hero.dispatch('pointermove',{clientX:20,clientY:10});hero.dispatch('pointerup');const x=dom.document.getElementById('inspector').querySelector('[data-path="scene.objects.0.x"]');assert.equal(Number(x.value),B.defaults().scene.objects[0].x+20);hero=dom.document.body.querySelector('.object-player');const handle=hero.querySelector('[data-corner="se"]');hero.onpointerdown({button:0,clientX:0,clientY:0,pointerId:2,target:handle,preventDefault(){}});hero.dispatch('pointermove',{clientX:25,clientY:25,shiftKey:false});hero.dispatch('pointerup');assert.equal(Number(dom.document.getElementById('inspector').querySelector('[data-path="scene.objects.0.w"]').value),B.defaults().scene.objects[0].w+25);dom.document.getElementById('undo').click();assert.equal(Number(dom.document.getElementById('inspector').querySelector('[data-path="scene.objects.0.w"]').value),B.defaults().scene.objects[0].w);dom.document.getElementById('undo').click()});
  test('Expanded font list and result/timeout editor controls',()=>{const tabs=dom.document.getElementById('tabs');tabs.onclick({target:{dataset:{tab:'title'}}});assert.equal(dom.document.getElementById('settings').querySelector('[data-path="titleScreen.fontFamily"]').children.length,40);tabs.onclick({target:{dataset:{tab:'result'}}});assert(dom.document.getElementById('settings').querySelector('[data-path="resultScreen.buttonStyle.glowColor"]'));assert.match(dom.document.body.querySelector('.game-feedback').textContent,/Верно/);tabs.onclick({target:{dataset:{tab:'final'}}});const control=dom.document.getElementById('settings').querySelector('[data-path="timeoutScreen.buttonStyle.color"]');control.value='#aa0033';control.dispatch('input');assert.equal(dom.document.body.querySelector('.timeout-cover').querySelector('button').style.background,'#aa0033');tabs.onclick({target:{dataset:{tab:'project'}}})});
  test('Editable title button and question colors apply live',()=>{const tabs=dom.document.getElementById('tabs');tabs.onclick({target:{dataset:{tab:'title'}}});const edit=(path,value,event='input')=>{const field=dom.document.getElementById('settings').querySelector('[data-path="'+path+'"]');field.value=value;field.dispatch(event)};edit('titleScreen.button','На площадку');edit('titleScreen.buttonStyle.color','#ff0066');edit('titleScreen.buttonStyle.textColor','#ffffff');edit('titleScreen.buttonStyle.width','310','change');const button=dom.document.body.querySelector('.game-cover').querySelector('button');assert.equal(button.textContent,'На площадку');assert.equal(button.style.background,'#ff0066');assert.equal(button.style.width,'310px');tabs.onclick({target:{dataset:{tab:'style'}}});edit('questionStyle.background','#301545');edit('questionStyle.glowColor','#ff0066');assert.equal(dom.document.body.querySelector('.game-scene').style['--question-bg'],'#301545');assert(dom.document.body.querySelector('.question-panel').style.boxShadow.includes('255,0,102'));tabs.onclick({target:{dataset:{tab:'project'}}})});
  test('Losing screen button style and text apply live',()=>{dom.document.getElementById('tabs').onclick({target:{dataset:{tab:'final'}}});const settings=dom.document.getElementById('settings');for(const [path,value] of [['loseScreen.button','Повторить попытку'],['loseScreen.buttonStyle.color','#8800cc'],['loseScreen.buttonStyle.textColor','#ffeebb'],['loseScreen.buttonStyle.glowColor','#ff0066']]){const field=settings.querySelector('[data-path="'+path+'"]');field.value=value;field.dispatch('input')}const button=dom.document.body.querySelector('.game-cover').querySelector('button');assert.equal(button.textContent,'Повторить попытку');assert.equal(button.style.background,'#8800cc');assert.equal(button.style.color,'#ffeebb');assert(button.style.boxShadow.includes('255,0,102'));dom.document.getElementById('tabs').onclick({target:{dataset:{tab:'project'}}})});
  dom.document.getElementById('export-html').click();const exported=await dom.downloads.find(d=>d.blob)?.blob.text();
  test('Export is standalone and excludes editor and unused languages',()=>{assert(exported);assert(!exported.includes('Мастерская учебных игр'));assert(!exported.includes('Все права защищены'));assert(!exported.includes('https://'));assert(!exported.includes('Deutsch'));assert.match(exported,/mountBasketball/);const gdom=environment(),c=vm.createContext(gdom.env);const rootEl=gdom.document.createElement('main');rootEl.id='game';gdom.document.body.append(rootEl);vm.runInContext(exported.match(/<script>([\s\S]*?)<\/script>/)[1],c);assert.match(gdom.document.body.textContent,/Каждый ответ/)});
  // Verify HTML script boundary safety with hostile author text.
  dom.document.getElementById('tabs').onclick({target:{dataset:{tab:'title'}}});const title=dom.document.getElementById('settings').querySelector('[data-path="titleScreen.title"]');title.value='</script><img src=x onerror=alert(1)>';title.dispatch('input');dom.document.getElementById('export-html').click();const hostile=await dom.downloads.filter(d=>d.blob).at(-1).blob.text();
  test('Author text cannot break exported script boundary',()=>{assert.equal([...hostile.matchAll(/<\/script>/g)].length,1);assert(!hostile.includes('<img src=x onerror'));assert(hostile.includes('\\u003c/script>'))});
  await dom.document.getElementById('optimize').onclick();dom.document.getElementById('export-html').click();const light=await dom.downloads.filter(d=>d.blob).at(-1).blob.text();
  test('Optimized export executes',()=>{const gdom=environment(),c=vm.createContext(gdom.env);const rootEl=gdom.document.createElement('main');rootEl.id='game';gdom.document.body.append(rootEl);vm.runInContext(light.match(/<script>([\s\S]*?)<\/script>/)[1],c);assert.match(gdom.document.body.textContent,/onerror=alert/) });
  test('Genially optimization compresses actual runnable code',()=>{const controls=dom.document.getElementById('modal-actions');assert(controls);controls.children.find(button=>button.textContent==='Скачать код').click()});
  const packedCode=await dom.downloads.filter(d=>d.blob).at(-1).blob.text();
  test('Compressed Genially code is smaller and round-trips exactly',()=>{const encoded=packedCode.match(/srcdoc="([\s\S]*?)"><\/iframe>/)[1];const loader=encoded.replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');const payload=loader.match(/atob\("([A-Za-z0-9+/=]+)"\)/)[1];const unpacked=gunzipSync(Buffer.from(payload,'base64')).toString();assert(unpacked.includes('mountBasketball'));assert(unpacked.includes('BasketballMath'));assert(!unpacked.includes('<form'));assert(!unpacked.includes('type="submit"'));assert(new Blob([packedCode]).size<new Blob([light]).size);const gdom=environment(),c=vm.createContext(gdom.env);const rootEl=gdom.document.createElement('main');rootEl.id='game';gdom.document.body.append(rootEl);vm.runInContext(unpacked.match(/<script>([\s\S]*?)<\/script>/)[1],c);assert.match(gdom.document.body.textContent,/onerror=alert/)});
  return {passed,ranges,numbers,exportBytes:new Blob([exported]).size,editorBytes:new Blob([html]).size,geniallyBytes:new Blob([packedCode]).size};
}
