import catalog from '../codemode/operations.json' with {type:'json'};
// Test preload used only by the disposable chat facility. Fail if a private menu reaches the model.
const network=globalThis.fetch;
globalThis.fetch=async function(/** @type {RequestInfo | URL} */ url,/** @type {RequestInit | undefined} */ init){
  if(String(url)!=='https://api.openai.com/v1/responses')return network(url,init);
  const prompt=JSON.parse(String(init?.body));
  const last=prompt.input.findLast((/** @type {{role:string}} */ m)=>m.role==='user').content;
  if(prompt.stream){
    const frames=['식사 계획과 ', '실제 섭취 기록 중 무엇을 볼까요?'].map(delta=>({type:'response.output_text.delta',delta}));
    return new Response([...frames,{type:'response.completed'}].map(f=>'data: '+JSON.stringify(f)+'\n\n').join(''));
  }
  const extraction=prompt.tools.length===1 && prompt.tools[0].name==='extract_menu_fields';
  const privateMenu='월별 직원 보수 대장';
  if(prompt.instructions.includes(privateMenu) || prompt.tools.some((/** @type {{name:string}} */ t)=>t.name==='care_migration_confirm'))
    throw Error('private schema visible');
  /** @type {string} */
  let fn;
  let args;
  if(extraction){
    if(last==='점검 결과 정상. 비상구 확인.'){
      fn='extract_menu_fields';args={values:{status:'정상',findings:'비상구 확인'},evidence:{status:'정상',findings:'비상구 확인'}};
    }else{
      fn='extract_menu_fields';args={values:{site:'1층',checkItem:'비상구',status:'정상'},evidence:{site:'1층',checkItem:'비상구',status:'글에 없는 결과'}};
    }
  }else if(last==='예시가람 어르신 점심은 드셨나요?'){
    fn='compare_meal';args={view:'actual',groups:[{scope:'named',names:['예시가람'],meals:['lunch'],mode:'unspecified',dates:[],dateQuote:''}]};
  }else if(last==='204호'){
    fn='answer_pending';args={roomName:'204호'};
  }else if(last==='예시가람 식사 기록 조회'){
    fn='care_meal_list';args={name:'예시가람'};
  }else if(last==='그분 같은 날 유효 계획'){
    fn='care_plan_effective';args={change:{mode:'continue'}};
  }else if(last==='그분 반기 평가 현황'){
    fn='care_assessment_halfYearStatus';args={change:{mode:'continue'}};
  }else if(last==='예시가람 보호자 상담 기록'){
    fn='care_consultation_record';args={name:'예시가람',participant:'guardian',summary:'생활 안내'};
  }else if(last==='예시가람 병실 배정하자'){
    fn='care_moveRoom';args={name:'예시가람'};
  }else if(/^\d+번 수급자 입소$/.test(last)){
    fn='care_admit';args={residentId:parseInt(last,10)};
  }else if(last==='수급자 전체 현황'){
    fn='care_facility_dashboard';args={};
  }else if(last==='메뉴 목록'){
    fn='care_workspace_schema';args={};
  }else if(last==='8-1 직원 대장을 만들자'){
    fn='care_workspace_record';args={menu:'8-1'};
  }else if(last==='방금 업무 다시 조회'){
    fn='care_workspace_list';args={menu:'6-2',change:{mode:'continue'}};
  }else{
    fn='care_workspace_record';args=last==='점검 결과 정상. 비상구 확인.'?{menu:'6-2',change:{mode:'continue'}}:{menu:'6-2',date:'2026-11-14'};
  }
  if(!extraction){
    if(prompt.tools.map((/** @type {{name:string}} */ t)=>t.name).join(',')!=='search,execute')throw Error('unexpected tool exposure');
    if(JSON.stringify(prompt).includes(privateMenu))throw Error('unauthorized menu exposed');
    const route=catalog.find(op=>'care_'+op.operation.replaceAll('.','_')===fn);
    if(prompt.tool_choice?.name==='search'){
      const envelope=JSON.stringify([prompt.tools,prompt.instructions]);
      if(catalog.some(op=>envelope.includes(op.description)))throw Error('business catalog leaked into initial request');
      args={purpose:last==='예시가람의 11월 14일 점심은?'?'ambiguous':'identified',action:last==='예시가람의 11월 14일 점심은?'?'미정':route?.intent.action??'조회',query:[last,route?.description,args.menu].filter(Boolean).join(' ')};fn='search';
    }else{
      if(last==='예시가람의 11월 14일 점심은?'){fn='ask_staff';args={fields:['operation'],message:'어떤 결과를 원하세요?'};}
      const found=JSON.parse(prompt.input.at(-1).output);
      if(last==='검색 범위 검수'){
        fn='care_migration_confirm';
        if(found.some((/** @type {{name:string}} */ t)=>t.name===fn))throw Error('unexpected unauthorized search result');
      }else if(!found.some((/** @type {{name:string}} */ t)=>t.name===fn))throw Error('expected discovery hit '+fn);
      args={name:fn,arguments:args};fn='execute';
    }
  }
  return Response.json({output:[{type:'function_call',call_id:'call_fixture',name:fn,arguments:JSON.stringify(args)}]});
};
