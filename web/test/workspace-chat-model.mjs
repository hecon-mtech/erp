// Test preload used only by the disposable chat facility. Fail if a private menu reaches the model.
const network=globalThis.fetch;
globalThis.fetch=async function(/** @type {RequestInfo | URL} */ url,/** @type {RequestInit | undefined} */ init){
  if(String(url)!=='https://api.openai.com/v1/responses')return network(url,init);
  const prompt=JSON.parse(String(init?.body));
  const last=prompt.input.at(-1).content;
  const extraction=prompt.tools.length===1 && prompt.tools[0].name==='extract_menu_fields';
  const privateMenu='월별 직원 보수 대장';
  if(prompt.instructions.includes(privateMenu) || prompt.tools.some((/** @type {{name:string}} */ t)=>t.name==='care_migration_confirm'))
    throw Error('private schema visible');
  let fn,args;
  if(extraction){
    if(last==='점검 결과 정상. 비상구 확인.'){
      fn='extract_menu_fields';args={values:{status:'정상',findings:'비상구 확인'},evidence:{status:'정상',findings:'비상구 확인'}};
    }else{
      fn='extract_menu_fields';args={values:{site:'1층',checkItem:'비상구',status:'정상'},evidence:{site:'1층',checkItem:'비상구',status:'글에 없는 결과'}};
    }
  }else if(last==='1번 수급자 입소'){
    fn='care_admit';args={residentId:1};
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
  return Response.json({output:[{type:'function_call',name:fn,arguments:JSON.stringify(args)}]});
};
