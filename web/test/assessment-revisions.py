from authorization import FacilityServer
import unittest


class AssessmentRevisions(FacilityServer):
    def test_revision_chain(self):
        def call(op,**fields):
            status,result=self.code('assessor',op,**fields)
            self.assertEqual((200,'success'),(status,result['status']),result)
            return result['result']
        base=dict(admissionId=1,templateVersionId=1000005,assessedOn='2026-11-14')
        item=call('assessment.create',**base,requestId='revision-create')['assessmentId']
        first=call('assessment.answer',assessmentId=item,expectedRevision=1,answers=[dict(itemCode='observation',value='확인 내용',rawScore=1)],requestId='revision-first')
        args=dict(assessmentId=item,expectedRevision=first['revision'],answers=[dict(itemCode='observation',value='확인 내용',rawScore=2)])
        self.assertEqual('error',self.code('assessor','assessment.answer',**args,requestId='reason-missing')[1]['status'])
        changed=call('assessment.answer',**args,changeReason='점수 대조',requestId='revision-second')
        self.assertEqual((1,2,'점수 대조'),tuple(changed['history'][0][k] for k in ('prior_score','score','reason')))
        call('assessment.complete',assessmentId=item,expectedRevision=changed['revision'],requestId='revision-complete')
        new=call('assessment.create',**base,priorAssessmentId=item,changeReason='완료본 재검토',requestId='revision-amend')['assessmentId']
        self.assertNotEqual(item,new)
        self.assertEqual(item,call('assessment.get',assessmentId=new)['amendment']['priorId'])
        self.assertEqual('complete',call('assessment.get',assessmentId=item)['status'])
        self.assertEqual('error',self.code('assessor','assessment.create',**base,priorAssessmentId=item,changeReason='다시',requestId='revision-fork')[1]['status'])

if __name__=='__main__':unittest.main()
