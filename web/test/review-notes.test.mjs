import {test} from 'node:test';
import assert from 'node:assert/strict';
import {suggestLayout} from '../src/lib/server/reviews/notes.ts';

test('note layout transmits only fact categories and rejects new clinical content',async()=>{
  const prior=process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY='local-test-placeholder';
  try{
    /** @type {Parameters<typeof suggestLayout>[0]} */
    const facts=[{role:'관찰',value:'가상 관찰 A'},{role:'조치',value:'가상 조치 B'}];
    for(const answer of ['grouped','새로운 내용']){
      const result=await suggestLayout(facts,true,async(_url,init)=>{
        const request=JSON.parse(String(init?.body));
        assert.equal(request.input,JSON.stringify(['관찰','조치']));
        assert.ok(!String(init?.body).includes('가상'));
        return Response.json({output:[{content:[{text:answer}]}]});
      });
      assert.ok(result.draft.includes('가상 관찰 A'));
      assert.ok(!result.draft.includes('새로운 내용'));
      assert.equal(result.style,answer==='grouped'?'grouped':'lines');
    }
    const fallback=await suggestLayout(facts,true,async()=>{throw new Error('offline')});
    assert.equal(fallback.method,'규칙 초안');
  }finally{
    if(prior===undefined)delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY=prior;
  }
});
