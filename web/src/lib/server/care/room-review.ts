type Fields=Record<string,unknown>;

/** Describe the room assignment after the shared subject resolver has run. */
export function reviewRoom(fields:Fields){
  const who=String(fields.name??('입소 건 '+fields.admissionId))+' 어르신';
  if(!fields.roomName)return {missing:['roomName'],message:who+'에게 배정할 생활실을 알려주세요.'};
  const target=who+' · '+fields.roomName;
  if(!fields.effectiveAt || /^\d{4}-\d{2}-\d{2}$/.test(String(fields.effectiveAt)))
    return {missing:['effectiveAt'],message:target+' 배정을 언제부터 적용할까요? 지금 적용하려면 “지금”이라고 답해 주세요.'};
  return {missing:[],message:target+'\n적용 일시 · '+fields.effectiveAt};
}
