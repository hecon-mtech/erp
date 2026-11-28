export const screens:Record<string,string>={
  '1-1':'roster','1-2':'assessments','1-3':'forms','1-4':'consultations','1-5':'outing-entry','1-9':'outings','1-8':'census','1-10':'monthly','2-1-1':'meal','3-4':'pressure'
};
export const categoryLabels:Record<string,string>={
  fall:'낙상',pressure_injury:'욕창',cognition:'인지',needs:'욕구사정',outcome:'결과평가',plan:'계획',explanation:'설명'
};
export const statusLabels:Record<string,string>={
  admitted:'입소',discharged:'퇴소',not_admitted:'미입소',not_recorded:'미작성',draft:'작성 중',confirmed:'확정',complete:'완료',explained:'설명',consented:'동의',declined:'동의 거부'
};

export const intakeLabels:Record<string,string>={none:'없음',refused:'거부',less_than_half:'절반 미만',half:'절반',half_or_more:'절반 이상',full:'전량',unknown:'확인 불가'};
