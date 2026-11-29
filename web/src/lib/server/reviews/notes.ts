export const reviewLayouts=['lines','grouped','paragraph'] as const;
export type Style=typeof reviewLayouts[number];
export function isReviewLayout(value:unknown):value is Style{return reviewLayouts.some(style=>style===value);}
type Fact={role:'관찰'|'조치'|'사유';value:string};
export function noteFacts(source:{events:{values:Record<string,unknown>}[];meals:Record<string,unknown>[]}){
  const facts:Fact[]=[];
  function add(role:Fact['role'],value:unknown){
    if(typeof value==='string'&&value.trim()&&!facts.some(f=>f.role===role&&f.value===value.trim()))facts.push({role,value:value.trim()});
  }
  for(const record of [...source.events.map(r=>r.values),...source.meals]){
    add('관찰',record.observation);add('조치',record.action??record.actionTaken);add('사유',record.reason);
  }
  return facts;
}
export function formatFacts(facts:Fact[],style:Style):string{
  if(style==='grouped')return (['관찰','조치','사유'] as const).flatMap(role=>{
    const matches=facts.filter(f=>f.role===role);
    return matches.length?[role+' · '+matches.map(f=>f.value).join(' / ')]:[];
  }).join('\n');
  return facts.map(f=>f.value).join(style==='paragraph'?' ':'\n');
}
// Only structural labels leave the facility. The renderer expands facts locally and accepts no model-authored clinical text.
export async function suggestLayout(facts:Fact[],useModel:boolean,send:typeof fetch=fetch){
  let style:Style='lines',method='규칙 초안';
  if(useModel && facts.length && process.env.OPENAI_API_KEY){
    try{
      const response=await send('https://api.openai.com/v1/responses',{method:'POST',
        headers:{Authorization:'Bearer '+process.env.OPENAI_API_KEY,'content-type':'application/json'},
        body:JSON.stringify({model:process.env.OPENAI_TEXT_MODEL||'gpt-4.1-mini',store:false,max_output_tokens:40,
          instructions:'한국어 업무 기록의 읽기 좋은 배치를 선택합니다. 서로 다른 유형은 grouped, 연속된 한 종류의 짧은 기록은 paragraph, 나머지는 lines. 허용된 영문 단어 하나만 반환하세요.',
          input:JSON.stringify(facts.map(f=>f.role))}),signal:AbortSignal.timeout(10000)});
      if(response.ok){
        const data=await response.json();
        const value=data.output?.flatMap((m:{content?:{text?:string}[]})=>m.content??[]).find((p:{text?:string})=>p.text)?.text?.trim();
        if(isReviewLayout(value)){style=value;method='AI 배치';}
      }
    }catch{ /* The confirmed source still supports local drafting. */ }
  }
  return {style,method,draft:formatFacts(facts,style)};
}
