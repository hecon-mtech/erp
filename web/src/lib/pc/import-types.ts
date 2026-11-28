export const importEntities=['resident','staff','institution','item','form'] as const;
export type Entity=typeof importEntities[number];
export const importLabels:Record<Entity,string>={resident:'수급자',staff:'직원',institution:'기관',item:'요금 품목',form:'평가 양식'};
export const importColumns:Record<Entity,string[]>={
  resident:['sourceKey','name','birthDate'],staff:['sourceKey','email'],institution:['sourceKey','name','institutionId'],
  item:['sourceKey','name','unit','category','from'],form:['sourceKey','title','toolCode','version']
};
export function importEntity(value:unknown):Entity {
  if(value===undefined || value===null || value==='')return 'resident';
  if(!importEntities.includes(value as Entity))throw new Error('지원하는 이전 자료 유형을 선택해 주세요.');
  return value as Entity;
}
export type ImportCheck={line:number;sourceKey:string;name:string;birthDate:string;targetId:number|string|null;
  status:'create'|'link'|'mapped'|'error';error:string|null};
export function importTotals(rows:ImportCheck[]){
  const totals={rows:rows.length,create:0,link:0,mapped:0,error:0};
  for(const row of rows)totals[row.status]++;
  return totals;
}
