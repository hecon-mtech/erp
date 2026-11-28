import {db} from '../db.ts';
import {CareError,day,invalid,text} from './input.ts';

type Fields=Record<string,unknown>;
function conflict(message:string):never{throw new CareError(409,'form_conflict',message);}
function limited(value:unknown,name:string,max:number){
  const s=text(value,name);
  if(s.length>max)invalid(name);
  return s;
}
export function installForm(f:Fields,actor:string){
  const store=db(),code=limited(f.toolCode,'도구 코드',80),title=limited(f.title,'양식명',200);
  if(!/^[a-zA-Z][a-zA-Z0-9._-]*$/.test(code)||/^DEMO_/i.test(code))invalid('도구 코드');
  const type=text(f.type,'평가 유형');
  if(!['basic','needs','outcome','case_followup'].includes(type))invalid('평가 유형');
  const category=f.category==null?null:text(f.category,'기초평가 분류');
  if(type==='basic'? !['fall','pressure_injury','cognition'].includes(category??'') : category!==null)invalid('기초평가 분류');
  const approved=day(f.approvedOn,'승인일'),effective=day(f.effectiveOn,'적용일');
  if(approved>effective)invalid('승인일과 적용일');
  const authority=limited(f.authority,'승인자 또는 승인 기관',300),source=limited(f.sourceRef,'원본 증빙',1000);
  const prior=store.prepare(`SELECT t.id,t.version,t.assessment_type,c.category,a.effective_on
    FROM assessment_template_version t LEFT JOIN form_approval a ON a.template_id=t.id
    LEFT JOIN basic_assessment_category c ON c.template_id=t.id
    WHERE t.tool_code=? ORDER BY t.version DESC LIMIT 1`).get(code);
  const version=Number(prior?.version??0);
  if(f.expectedPreviousVersion!==version)conflict('최신 양식 버전을 다시 확인해 주세요.');
  if(prior && (prior.effective_on===null || prior.assessment_type!==type || (prior.category??null)!==category))
    conflict('이전 승인 양식과 동일한 도구·유형·분류를 사용해 주세요.');
  if(prior && effective<=String(prior.effective_on))conflict('새 적용일은 이전 버전의 적용일보다 뒤여야 합니다.');
  if(!Array.isArray(f.items)||!f.items.length||f.items.length>300)invalid('문항 목록');
  const keys=new Set<string>();
  const items=f.items.map(raw=>{
    if(!raw||Array.isArray(raw)||typeof raw!=='object')invalid('문항');
    const i=raw as Fields;
    const itemCode=limited(i.itemCode,'문항 코드',80),role=limited(i.requiredRole,'작성 직종',80),valueType=text(i.valueType,'응답 형식');
    if(!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(itemCode)||keys.has(itemCode))invalid('중복 또는 잘못된 문항 코드');
    keys.add(itemCode);
    if(typeof i.required!=='boolean'||!['text','number','boolean'].includes(valueType))invalid('필수 여부·응답 형식');
    if(!store.prepare("SELECT 1 FROM role_permission WHERE role=? AND permission='assessment.write'").get(role))
      invalid('평가 작성 권한을 보유한 직종');
    return {itemCode,role,valueType,domain:limited(i.domain,'평가 영역',200),prompt:limited(i.prompt,'문항',2000),required:Number(i.required)};
  });
  const newId=Number(store.prepare('SELECT max(coalesce(max(id),0),2000000)+1 AS next FROM assessment_template_version').get()!.next);
  store.prepare('INSERT INTO assessment_template_version(id,assessment_type,tool_code,version,title) VALUES(?,?,?,?,?)').run(newId,type,code,version+1,title);
  store.prepare('INSERT INTO form_approval(template_id,predecessor_id,approved_on,effective_on,authority,source_ref,installed_by) VALUES(?,?,?,?,?,?,?)')
    .run(newId,prior?.id??null,approved,effective,authority,source,actor);
  const write=store.prepare('INSERT INTO assessment_template_item(template_id,item_code,domain,prompt,value_type,required_role,required) VALUES(?,?,?,?,?,?,?)');
  for(const i of items)write.run(newId,i.itemCode,i.domain,i.prompt,i.valueType,i.role,i.required);
  if(category)store.prepare('INSERT INTO basic_assessment_category(template_id,category) VALUES(?,?)').run(newId,category);
  return {templateVersionId:newId,toolCode:code,version:version+1,previousTemplateId:prior?.id??null,itemCount:items.length};
}
export function applicableForm(templateId:number,date:string){
  const row=db().prepare(`SELECT t.tool_code,a.effective_on FROM form_approval a
    JOIN assessment_template_version t ON t.id=a.template_id WHERE a.template_id=?`).get(templateId);
  if(!row)return;
  const applicable=db().prepare(`SELECT t.id FROM assessment_template_version t JOIN form_approval a ON a.template_id=t.id
    WHERE t.tool_code=? AND a.effective_on<=? ORDER BY a.effective_on DESC LIMIT 1`).get(row.tool_code,date);
  if(applicable?.id!==templateId)conflict('평가일에 유효한 양식 버전을 선택해 주세요.');
}
